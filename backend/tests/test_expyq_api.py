# ExPYQ API regression: auth, admin-protected CRUD, PDF upload/view/download
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
ADMIN = {"email": "admin@sarkaripyq.in", "password": "Admin@123"}
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


@pytest.fixture(scope="module")
def token():
    r = requests.post(f"{API}/auth/login", json=ADMIN, timeout=20)
    if r.status_code != 200:
        pytest.skip(f"login failed {r.status_code} {r.text}")
    return r.json()["token"]


@pytest.fixture(scope="module")
def H(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="module")
def setup(H):
    c = requests.post(f"{API}/categories", json={"name": "TEST_Cat", "eligibility": "Grad"}, headers=H, timeout=20).json()
    e = requests.post(f"{API}/exams", json={"category_id": c["id"], "name": "TEST_Exam", "about": "About text",
                                            "conducting_body": "TEST Body", "official_website": "https://example.com"},
                      headers=H, timeout=20).json()
    yield {"cat": c, "exam": e}
    requests.delete(f"{API}/categories/{c['id']}", headers=H, timeout=20)


# --- auth ---
def test_login_ok():
    r = requests.post(f"{API}/auth/login", json=ADMIN, timeout=20)
    assert r.status_code == 200
    d = r.json()
    assert d["user"]["role"] == "admin" and isinstance(d["token"], str)


def test_login_bad():
    r = requests.post(f"{API}/auth/login", json={"email": ADMIN["email"], "password": "wrong"}, timeout=20)
    assert r.status_code == 401


def test_me(H):
    r = requests.get(f"{API}/auth/me", headers=H, timeout=20)
    assert r.status_code == 200 and r.json()["email"] == ADMIN["email"]
    assert "password_hash" not in r.json()


def test_me_no_token():
    assert requests.get(f"{API}/auth/me", timeout=20).status_code == 401


def test_bruteforce_lockout():
    email = f"test_lock_{uuid.uuid4().hex[:6]}@x.com"
    codes = [requests.post(f"{API}/auth/login", json={"email": email, "password": "bad"}, timeout=20).status_code for _ in range(6)]
    assert codes[:5] == [401] * 5
    assert codes[5] == 429


# --- unauth writes ---
@pytest.mark.parametrize("method,path", [
    ("post", "/categories"), ("put", "/categories/x"), ("delete", "/categories/x"),
    ("post", "/exams"), ("put", "/exams/x"), ("delete", "/exams/x"),
    ("post", "/papers"), ("put", "/papers/x"), ("delete", "/papers/x"),
])
def test_unauth_writes_401(method, path):
    kwargs = {"json": {"name": "x", "category_id": "x"}} if method != "delete" and path != "/papers" else {}
    if path == "/papers" and method == "post":
        kwargs = {"data": {"exam_id": "x", "title": "t", "year": "2020"}, "files": {"file": ("a.pdf", PDF, "application/pdf")}}
    r = getattr(requests, method)(f"{API}{path}", timeout=20, **kwargs)
    assert r.status_code == 401, r.text


# --- exam CRUD ---
def test_exam_details_persist(setup, H):
    e = setup["exam"]
    payload = {**{k: e[k] for k in ["category_id", "name", "name_hi", "description", "about_hi"]},
               "about": "Updated about", "conducting_body": "SSC", "official_website": "https://ssc.gov.in"}
    r = requests.put(f"{API}/exams/{e['id']}", json=payload, headers=H, timeout=20)
    assert r.status_code == 200 and r.json()["about"] == "Updated about"
    g = requests.get(f"{API}/exams/{e['id']}", timeout=20).json()
    assert g["conducting_body"] == "SSC" and g["official_website"] == "https://ssc.gov.in"


def test_exam_404():
    assert requests.get(f"{API}/exams/nope", timeout=20).status_code == 404


# --- papers ---
def test_upload_multiple_pdfs_view_download_edit_delete(setup, H):
    eid = setup["exam"]["id"]
    ids = []
    for yr in (2024, 2023):
        r = requests.post(f"{API}/papers", headers=H, timeout=120,
                          data={"exam_id": eid, "title": f"TEST_Paper {yr}", "year": str(yr), "subject": "GK",
                                "language": "Hindi", "about": f"about {yr}"},
                          files={"file": ("p.pdf", PDF, "application/pdf")})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["file_path"] and d["file_size"] == len(PDF) and d["about"] == f"about {yr}"
        ids.append(d["id"])
    lst = requests.get(f"{API}/papers", params={"exam_id": eid}, timeout=20).json()
    assert {p["id"] for p in lst} == set(ids)
    assert lst[0]["year"] == 2024  # sorted desc
    assert len(requests.get(f"{API}/papers", params={"exam_id": eid, "year": 2023}, timeout=20).json()) == 1
    assert len(requests.get(f"{API}/papers", params={"q": "about 2024"}, timeout=20).json()) >= 1

    v = requests.get(f"{API}/papers/{ids[0]}/file", timeout=60)
    assert v.status_code == 200 and v.content.startswith(b"%PDF")
    assert v.headers["content-type"].startswith("application/pdf")
    assert v.headers["content-disposition"].startswith("inline")
    dl = requests.get(f"{API}/papers/{ids[0]}/file?download=true", timeout=60)
    assert dl.status_code == 200 and dl.headers["content-disposition"].startswith("attachment")

    u = requests.put(f"{API}/papers/{ids[0]}", json={"title": "TEST_Edited", "year": 2022}, headers=H, timeout=20)
    assert u.status_code == 200 and u.json()["title"] == "TEST_Edited" and u.json()["year"] == 2022
    assert u.json()["about"] == "about 2024"

    assert requests.delete(f"{API}/papers/{ids[1]}", headers=H, timeout=20).status_code == 200
    assert requests.get(f"{API}/papers/{ids[1]}/file", timeout=20).status_code == 404


def test_non_pdf_rejected(setup, H):
    r = requests.post(f"{API}/papers", headers=H, timeout=60,
                      data={"exam_id": setup["exam"]["id"], "title": "TEST_bad", "year": "2020"},
                      files={"file": ("x.pdf", b"hello not pdf", "application/pdf")})
    assert r.status_code == 400


def test_upload_unknown_exam(H):
    r = requests.post(f"{API}/papers", headers=H, timeout=60,
                      data={"exam_id": "nope", "title": "TEST_bad", "year": "2020"},
                      files={"file": ("x.pdf", PDF, "application/pdf")})
    assert r.status_code == 404


def test_existing_ssc_cgl_files():
    eid = "0ae7ec08-ddf7-4eee-8595-3ad6dc23d85a"
    lst = [p for p in requests.get(f"{API}/papers", params={"exam_id": eid}, timeout=20).json() if p["file_path"]]
    assert len(lst) >= 1
    r = requests.get(f"{API}/papers/{lst[0]['id']}/file", timeout=60)
    assert r.status_code == 200 and r.content.startswith(b"%PDF")


def test_category_cascade_delete(H):
    c = requests.post(f"{API}/categories", json={"name": "TEST_Casc"}, headers=H, timeout=20).json()
    e = requests.post(f"{API}/exams", json={"category_id": c["id"], "name": "TEST_CascExam"}, headers=H, timeout=20).json()
    assert requests.delete(f"{API}/categories/{c['id']}", headers=H, timeout=20).status_code == 200
    assert requests.get(f"{API}/exams/{e['id']}", timeout=20).status_code == 404
