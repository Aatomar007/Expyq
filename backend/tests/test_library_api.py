import os
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")


def test_health_and_seeded_categories():
    r = requests.get(f"{BASE_URL}/api/health", timeout=15)
    assert r.status_code == 200 and r.json()["status"] == "ok"
    r = requests.get(f"{BASE_URL}/api/categories", timeout=15)
    assert r.status_code == 200
    assert len(r.json()) >= 8


def test_empty_library_lists_and_crud_persistence():
    categories = requests.get(f"{BASE_URL}/api/categories", timeout=15).json()
    category = requests.post(f"{BASE_URL}/api/categories", json={
        "name": "TEST Category", "name_hi": "परीक्षण", "eligibility": "Graduation"
    }, timeout=15)
    assert category.status_code == 200
    cid = category.json()["id"]
    exam = requests.post(f"{BASE_URL}/api/exams", json={
        "category_id": cid, "name": "TEST Exam", "name_hi": "परीक्षा"
    }, timeout=15)
    assert exam.status_code == 200
    eid = exam.json()["id"]
    paper = requests.post(f"{BASE_URL}/api/papers", json={
        "exam_id": eid, "title": "TEST Paper", "year": 2024,
        "subject": "General", "language": "English",
        "official_url": "https://example.com/test.pdf"
    }, timeout=15)
    assert paper.status_code == 200
    pid = paper.json()["id"]
    found = requests.get(f"{BASE_URL}/api/papers", params={"exam_id": eid}, timeout=15)
    assert found.status_code == 200 and found.json()[0]["title"] == "TEST Paper"
    assert requests.delete(f"{BASE_URL}/api/papers/{pid}", timeout=15).status_code == 200
    assert requests.delete(f"{BASE_URL}/api/exams/{eid}", timeout=15).status_code == 200
    assert requests.delete(f"{BASE_URL}/api/categories/{cid}", timeout=15).status_code == 200