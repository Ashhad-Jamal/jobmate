"""Tests for clean.py. Run from the scraper/ folder:  python -m unittest -v"""

import unittest

from clean import clean_job, dedupe, extract_email, normalize_city


def is_duplicate(title_a: str, title_b: str) -> bool:
    jobs = [
        {"title": title_a, "company": "Acme", "source_url": "https://a"},
        {"title": title_b, "company": "Acme", "source_url": "https://b"},
    ]
    return len(dedupe(jobs)) == 1


class DedupeTest(unittest.TestCase):
    def test_same_job_with_filler_words_is_removed(self):
        self.assertTrue(is_duplicate("Sales Representative - Remote", "Sales Representative"))
        self.assertTrue(is_duplicate("Sr. Full-Stack Engineer, Contract", "Senior Full-Stack Engineer | Global"))
        self.assertTrue(is_duplicate("Support Engineer (KHI)", "Support Engineer"))
        self.assertTrue(is_duplicate("Senior DevOp's Engineer", "Senior DevOps Engineer"))

    def test_different_jobs_are_kept(self):
        self.assertFalse(is_duplicate("Software Engineer - C#", "Software Engineer - Python"))
        self.assertFalse(is_duplicate("Urdu Language Specialist", "Dari Language Specialist"))
        self.assertFalse(is_duplicate("C++ Engineer", "R Engineer"))
        self.assertFalse(is_duplicate("Software Engineer I", "Software Engineer II"))
        self.assertFalse(is_duplicate("Account Engineer", "Account Engineer Lead"))

    def test_same_title_at_different_companies_is_kept(self):
        jobs = [
            {"title": "React Developer", "company": "A", "source_url": "https://a"},
            {"title": "React Developer", "company": "B", "source_url": "https://b"},
        ]
        self.assertEqual(len(dedupe(jobs)), 2)

    def test_same_url_is_removed(self):
        jobs = [
            {"title": "React Developer", "company": "A", "source_url": "https://a"},
            {"title": "Different title", "company": "B", "source_url": "https://a"},
        ]
        self.assertEqual(len(dedupe(jobs)), 1)


class NormalizeCityTest(unittest.TestCase):
    def test_aliases(self):
        self.assertEqual(normalize_city("Khi"), "Karachi")
        self.assertEqual(normalize_city("LHR"), "Lahore")
        self.assertEqual(normalize_city("isb"), "Islamabad")
        self.assertEqual(normalize_city("Lahore, Pakistan"), "Lahore")
        self.assertEqual(normalize_city("Work from home"), "Remote")

    def test_unknown_city_is_title_cased(self):
        self.assertEqual(normalize_city("sukkur"), "Sukkur")

    def test_empty(self):
        self.assertIsNone(normalize_city(""))
        self.assertIsNone(normalize_city(None))


class ExtractEmailTest(unittest.TestCase):
    def test_finds_apply_email(self):
        self.assertEqual(extract_email("Send your CV to HR@Company.pk."), "hr@company.pk")

    def test_skips_noreply(self):
        self.assertEqual(extract_email("noreply@x.com or jobs@abc.com"), "jobs@abc.com")

    def test_no_email(self):
        self.assertIsNone(extract_email("Apply on our website"))


class CleanJobTest(unittest.TestCase):
    def test_cleans_fields(self):
        job = clean_job({
            "title": "  React   Developer ",
            "company": "Acme",
            "city": "khi",
            "description": "<p>Join us<br>Send CV: jobs@acme.pk</p>",
            "source": "test",
            "source_url": "https://a",
        })
        self.assertEqual(job["title"], "React Developer")
        self.assertEqual(job["city"], "Karachi")
        self.assertEqual(job["description"], "Join us\nSend CV: jobs@acme.pk")
        self.assertEqual(job["apply_email"], "jobs@acme.pk")

    def test_rejects_job_without_title_or_url(self):
        self.assertIsNone(clean_job({"title": "", "source": "t", "source_url": "https://a"}))
        self.assertIsNone(clean_job({"title": "Dev", "source": "t", "source_url": ""}))


if __name__ == "__main__":
    unittest.main()
