// Runs database/schema.sql on an in-memory Postgres (PGlite) with small stand-ins
// for Supabase's auth and storage schemas, then checks the security rules.

import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, it } from "vitest";

const SCHEMA = readFileSync(path.resolve(__dirname, "../../database/schema.sql"), "utf8");

// Minimal versions of what Supabase provides. auth.uid() reads the user id we set per "request".
const SUPABASE_STUB = `
  create role anon; create role authenticated;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  grant usage on schema auth, storage, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant usage on sequence storage.objects_id_seq to authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable
    as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant execute on function storage.foldername(text) to authenticated;
`;

const ALI = "11111111-1111-1111-1111-111111111111";
const SARA = "22222222-2222-2222-2222-222222222222";

let db: PGlite;

async function actAs(userId: string | null) {
  await db.exec("reset role");
  if (userId) {
    await db.exec(`set role authenticated; select set_config('request.jwt.sub', '${userId}', false)`);
  } else {
    await db.exec(`set role anon; select set_config('request.jwt.sub', '', false)`);
  }
}

async function asAdmin() {
  await db.exec("reset role; select set_config('request.jwt.sub', '', false)");
}

async function addApplication(userId: string, title: string) {
  await db.query("insert into public.applications (user_id, job_text, job_title) values ($1, 'job text', $2)", [
    userId,
    title,
  ]);
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(SCHEMA);
  await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
    ('${ALI}', 'ali@example.com', '{"full_name": "Ali Khan"}'),
    ('${SARA}', 'sara@example.com', '{"name": "Sara"}')`);
});

describe("schema setup", () => {
  it("can be run twice without errors", async () => {
    await expect(db.exec(SCHEMA)).resolves.toBeDefined();
  });

  it("creates a profile automatically when a user signs up", async () => {
    const { rows } = await db.query("select id, name, email from public.profiles order by email");
    expect(rows).toEqual([
      { id: ALI, name: "Ali Khan", email: "ali@example.com" },
      { id: SARA, name: "Sara", email: "sara@example.com" },
    ]);
  });

  it("replaces the old scraper tables from the first version", async () => {
    const old = new PGlite();
    await old.exec(SUPABASE_STUB);
    await old.exec(`
      create table public.jobs (id bigint primary key, source_url text);
      create table public.profiles (id uuid primary key, cities text[]);
      create table public.matches (user_id uuid, job_id bigint references public.jobs);
      create table public.applications (id bigint primary key, job_id bigint references public.jobs);
    `);
    await old.exec(SCHEMA);
    const { rows } = await old.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public' order by 1",
    );
    expect(rows.map((r) => r.table_name)).toEqual(["applications", "gmail_connections", "profiles"]);
    const columns = await old.query("select 1 from information_schema.columns where table_name = 'applications' and column_name = 'job_text'");
    expect(columns.rows).toHaveLength(1);
  });
});

describe("privacy (Row Level Security)", () => {
  beforeEach(async () => {
    await addApplication(ALI, "React Developer");
    await addApplication(SARA, "Accountant");
  });

  it("each user only sees their own applications", async () => {
    await actAs(ALI);
    const { rows } = await db.query("select job_title from public.applications");
    expect(rows).toEqual([{ job_title: "React Developer" }]);
  });

  it("a user can't change or delete someone else's application", async () => {
    await actAs(ALI);
    await db.exec("update public.applications set status = 'rejected'; delete from public.applications where job_title = 'Accountant'");
    await asAdmin();
    const { rows } = await db.query("select status from public.applications where job_title = 'Accountant'");
    expect(rows).toEqual([{ status: "saved" }]);
  });

  it("a user can't create an application in someone else's name", async () => {
    await actAs(ALI);
    await expect(addApplication(SARA, "Fake")).rejects.toThrow(/row-level security/);
  });

  it("a user only sees their own profile and CV text", async () => {
    await actAs(SARA);
    const { rows } = await db.query("select email from public.profiles");
    expect(rows).toEqual([{ email: "sara@example.com" }]);
  });

  it("visitors who aren't logged in can't read anything", async () => {
    await actAs(null);
    await expect(db.query("select * from public.applications")).rejects.toThrow(/permission denied/);
    await expect(db.query("select * from public.profiles")).rejects.toThrow(/permission denied/);
  });

  it("rejects an unknown application status", async () => {
    await actAs(ALI);
    await expect(db.exec("update public.applications set status = 'hired'")).rejects.toThrow(/check constraint/);
  });
});

describe("Gmail connections", () => {
  const connect = (userId: string, address: string) =>
    db.query("insert into public.gmail_connections (user_id, gmail_address, refresh_token_enc) values ($1, $2, 'v1.enc')", [
      userId,
      address,
    ]);

  it("a user can connect, see and disconnect only their own Gmail", async () => {
    await asAdmin();
    await connect(SARA, "sara@gmail.com");
    await actAs(ALI);
    await connect(ALI, "ali@gmail.com");
    const { rows } = await db.query("select gmail_address from public.gmail_connections");
    expect(rows).toEqual([{ gmail_address: "ali@gmail.com" }]);

    await db.exec("delete from public.gmail_connections");
    await asAdmin();
    const left = await db.query("select gmail_address from public.gmail_connections");
    expect(left.rows).toEqual([{ gmail_address: "sara@gmail.com" }]);
  });

  it("a user can't connect a Gmail in someone else's name", async () => {
    await actAs(ALI);
    await expect(connect(SARA, "evil@gmail.com")).rejects.toThrow(/row-level security/);
  });

  it("visitors who aren't logged in can't see connections", async () => {
    await actAs(null);
    await expect(db.query("select * from public.gmail_connections")).rejects.toThrow(/permission denied/);
  });

  it("adds sent_at to applications from an older database", async () => {
    await db.exec("alter table public.applications drop column sent_at");
    await db.exec(SCHEMA);
    const { rows } = await db.query("select 1 from information_schema.columns where table_name = 'applications' and column_name = 'sent_at'");
    expect(rows).toHaveLength(1);
  });
});

describe("daily AI limit", () => {
  const consume = async () =>
    (await db.query<{ ok: boolean }>("select public.consume_ai_credit() as ok")).rows[0].ok;

  it("allows 30 AI requests a day, then refuses", async () => {
    await actAs(ALI);
    for (let i = 0; i < 30; i++) expect(await consume()).toBe(true);
    expect(await consume()).toBe(false);
  });

  it("resets the next day", async () => {
    await actAs(ALI);
    for (let i = 0; i < 31; i++) await consume();
    await asAdmin();
    await db.exec(`update public.profiles set ai_calls_date = current_date - 1 where id = '${ALI}'`);
    await actAs(ALI);
    expect(await consume()).toBe(true);
    await asAdmin();
    const { rows } = await db.query(`select ai_calls_today from public.profiles where id = '${ALI}'`);
    expect(rows).toEqual([{ ai_calls_today: 1 }]);
  });

  it("users can't reset their own counter", async () => {
    await actAs(ALI);
    await expect(db.exec("update public.profiles set ai_calls_today = 0")).rejects.toThrow(/permission denied/);
  });

  it("users can still update their CV", async () => {
    await actAs(ALI);
    await db.exec("update public.profiles set cv_text = 'My CV', cv_file_name = 'cv.pdf'");
    const { rows } = await db.query("select cv_text from public.profiles");
    expect(rows).toEqual([{ cv_text: "My CV" }]);
  });

  it("each user has their own limit", async () => {
    await actAs(ALI);
    for (let i = 0; i < 31; i++) await consume();
    await actAs(SARA);
    expect(await consume()).toBe(true);
  });

  it("visitors who aren't logged in can't use AI", async () => {
    await actAs(null);
    await expect(consume()).rejects.toThrow(/permission denied/);
  });
});

describe("CV storage", () => {
  it("a user can upload to their own folder only", async () => {
    await actAs(ALI);
    await db.exec(`insert into storage.objects (bucket_id, name) values ('cvs', '${ALI}/cv.pdf')`);
    await expect(
      db.exec(`insert into storage.objects (bucket_id, name) values ('cvs', '${SARA}/cv.pdf')`),
    ).rejects.toThrow(/row-level security/);
  });

  it("a user can't read someone else's CV file", async () => {
    await asAdmin();
    await db.exec(`insert into storage.objects (bucket_id, name) values ('cvs', '${SARA}/cv.pdf')`);
    await actAs(ALI);
    const { rows } = await db.query("select name from storage.objects");
    expect(rows).toEqual([]);
  });
});
