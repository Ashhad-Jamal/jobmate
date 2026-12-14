import { requireUser } from "@/lib/auth";
import { cvDownloadName } from "@/lib/cv-file";

// Downloads the logged-in user's own CV (used by "Download CV" and "Open in Gmail").
// The storage rules in schema.sql only let a user read files in their own folder.
export async function GET() {
  const { user, supabase } = await requireUser();
  const { data: profile } = await supabase
    .from("profiles")
    .select("cv_path, cv_file_name")
    .eq("id", user.id)
    .single();
  if (!profile?.cv_path) return new Response("Please upload your CV first.", { status: 404 });

  const file = await supabase.storage.from("cvs").download(profile.cv_path);
  if (file.error) {
    console.error("CV download failed", file.error);
    return new Response("We couldn't load your CV. Please try again.", { status: 500 });
  }

  return new Response(file.data, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${cvDownloadName(profile.cv_file_name)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
