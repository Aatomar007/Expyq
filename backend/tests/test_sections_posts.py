# ExPYQ API regression: sections (home columns), posts (jobs/results/admit cards), drive-link papers, sitemap
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@sarkaripyq.in", "password": "Admin@123"}
DRIVE = "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing"


@pytest.fixture(scope="module")
def H():
    r = requests.post(f"{API}/auth/login", json=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip("login failed")
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def section(H):
    s = requests.post(f"{API}/sections", json={"name": "TEST_Col", "name_hi": "टेस्ट", "order": 99}, headers=H, timeout=20).json()
    yield s
    requests.delete(f"{API}/sections/{s['id']}", headers=H, timeout=20)


# --- sections ---
def test_default_sections_order():
    r = requests.get(f"{API}/sections", timeout=20)
    assert r.status_code == 200
    names = [s["name"] for s in r.json()]
    assert names[:3] == ["Latest Jobs", "Results", "Admit Cards"]
    assert all("_id" not in s for s in r.json())


def test_section_writes_need_admin():
    assert requests.post(f"{API}/sections", json={"name": "TEST_x"}, timeout=20).status_code == 401
    assert requests.put(f"{API}/sections/abc", json={"name": "TEST_x"}, timeout=20).status_code == 401
    assert requests.delete(f"{API}/sections/abc", timeout=20).status_code == 401


def test_section_crud(H, section):
    ids = [s["id"] for s in requests.get(f"{API}/sections", timeout=20).json()]
    assert section["id"] in ids
    r = requests.put(f"{API}/sections/{section['id']}", json={"name": "TEST_Col2", "name_hi": "x", "order": 99}, headers=H, timeout=20)
    assert r.status_code == 200 and r.json()["name"] == "TEST_Col2"
    assert requests.put(f"{API}/sections/nope", json={"name": "x"}, headers=H, timeout=20).status_code == 404


# --- posts ---
def test_post_writes_need_admin(section):
    assert requests.post(f"{API}/posts", json={"section_id": section["id"], "title": "TEST"}, timeout=20).status_code == 401
    assert requests.delete(f"{API}/posts/abc", timeout=20).status_code == 401


def test_post_crud_links(H, section):
    payload = {"section_id": section["id"], "title": "TEST_Post", "details": "Full details", "vacancy": "100",
               "links": [{"label": "Apply Online", "url": "https://example.com/apply"},
                         {"label": "Official Notification", "url": ""},
                         {"label": "", "url": "https://x.com"},
                         {"label": "Extra", "url": "http://example.org"}]}
    r = requests.post(f"{API}/posts", json=payload, headers=H, timeout=20)
    assert r.status_code == 200, r.text
    p = r.json()
    assert [l["label"] for l in p["links"]] == ["Apply Online", "Extra"]
    g = requests.get(f"{API}/posts/{p['id']}", timeout=20).json()
    assert g["details"] == "Full details" and g["vacancy"] == "100" and len(g["links"]) == 2
    lst = requests.get(f"{API}/posts", params={"section_id": section["id"]}, timeout=20).json()
    assert any(x["id"] == p["id"] for x in lst) and "details" not in lst[0]
    # update
    payload["title"] = "TEST_Post2"; payload["links"] = [{"label": "Only", "url": "https://a.com"}]
    u = requests.put(f"{API}/posts/{p['id']}", json=payload, headers=H, timeout=20)
    assert u.status_code == 200 and u.json()["title"] == "TEST_Post2" and len(u.json()["links"]) == 1
    # sitemap
    sm = requests.get(f"{API}/sitemap.xml", timeout=20)
    assert sm.status_code == 200 and f"/post/{p['id']}" in sm.text
    # delete
    assert requests.delete(f"{API}/posts/{p['id']}", headers=H, timeout=20).status_code == 200
    assert requests.get(f"{API}/posts/{p['id']}", timeout=20).status_code == 404


def test_post_bad_link_400(H, section):
    r = requests.post(f"{API}/posts", json={"section_id": section["id"], "title": "TEST_bad",
                                            "links": [{"label": "Apply", "url": "javascript:alert(1)"}]}, headers=H, timeout=20)
    assert r.status_code == 400
    r = requests.post(f"{API}/posts", json={"section_id": section["id"], "title": "TEST_bad",
                                            "links": [{"label": "Apply", "url": "www.x.com"}]}, headers=H, timeout=20)
    assert r.status_code == 400


def test_post_unknown_section_404(H):
    r = requests.post(f"{API}/posts", json={"section_id": "nope", "title": "TEST"}, headers=H, timeout=20)
    assert r.status_code == 404


def test_delete_section_cascades_posts(H):
    s = requests.post(f"{API}/sections", json={"name": "TEST_Casc"}, headers=H, timeout=20).json()
    p = requests.post(f"{API}/posts", json={"section_id": s["id"], "title": "TEST_c"}, headers=H, timeout=20).json()
    assert requests.delete(f"{API}/sections/{s['id']}", headers=H, timeout=20).status_code == 200
    assert requests.get(f"{API}/posts/{p['id']}", timeout=20).status_code == 404


def test_sample_post_exists():
    r = requests.get(f"{API}/posts/419ace74-9bbf-4232-a115-fca267693ba1", timeout=20)
    assert r.status_code == 200 and len(r.json()["links"]) >= 1


# --- drive-link papers ---
def test_drive_paper(H):
    c = requests.post(f"{API}/categories", json={"name": "TEST_DriveCat"}, headers=H, timeout=20).json()
    try:
        e = requests.post(f"{API}/exams", json={"category_id": c["id"], "name": "TEST_DriveExam"}, headers=H, timeout=20).json()
        bad = requests.post(f"{API}/papers", data={"exam_id": e["id"], "title": "TEST_P", "year": 2024, "drive_url": "https://example.com/a.pdf"}, headers=H, timeout=20)
        assert bad.status_code == 400
        none = requests.post(f"{API}/papers", data={"exam_id": e["id"], "title": "TEST_P", "year": 2024}, headers=H, timeout=20)
        assert none.status_code == 400
        ok = requests.post(f"{API}/papers", data={"exam_id": e["id"], "title": "TEST_P", "year": 2024, "drive_url": DRIVE}, headers=H, timeout=20)
        assert ok.status_code == 200 and ok.json()["official_url"] == DRIVE and ok.json()["file_path"] == ""
        lst = requests.get(f"{API}/papers", params={"exam_id": e["id"]}, timeout=20).json()
        assert len(lst) == 1
        bu = requests.put(f"{API}/papers/{ok.json()['id']}", json={"official_url": "https://evil.com/x"}, headers=H, timeout=20)
        assert bu.status_code == 400
    finally:
        requests.delete(f"{API}/categories/{c['id']}", headers=H, timeout=20)
