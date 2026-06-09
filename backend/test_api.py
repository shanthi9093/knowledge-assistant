#!/usr/bin/env python3
"""
Quick smoke-test script for the Knowledge Assistant API.
Run with: python test_api.py
Requires: pip install httpx
"""

import httpx
import json
import sys

BASE_URL = "http://localhost:8000"
TEST_EMAIL = "test@example.com"
TEST_PASSWORD = "testpass123"
TOKEN = None


def check(label: str, response: httpx.Response, expected_status: int):
    ok = response.status_code == expected_status
    status = "✅" if ok else "❌"
    print(f"  {status} {label}: {response.status_code}")
    if not ok:
        print(f"     → {response.text[:200]}")
    return ok


def run_tests():
    global TOKEN
    client = httpx.Client(base_url=BASE_URL, timeout=30)

    print("\n🧪 Knowledge Assistant API Tests\n")

    # Health check
    print("── Health ──────────────────────────")
    r = client.get("/health")
    check("GET /health", r, 200)

    # Register
    print("\n── Auth ────────────────────────────")
    r = client.post("/auth/register", json={
        "email": TEST_EMAIL,
        "username": "testuser",
        "password": TEST_PASSWORD,
        "full_name": "Test User"
    })
    if r.status_code == 400 and "already" in r.text:
        print("  ⚠️  User already exists, trying login...")
    else:
        check("POST /auth/register", r, 201)

    # Login
    r = client.post("/auth/login", json={"email": TEST_EMAIL, "password": TEST_PASSWORD})
    if check("POST /auth/login", r, 200):
        TOKEN = r.json()["access_token"]
        client.headers["Authorization"] = f"Bearer {TOKEN}"

    # Me
    r = client.get("/auth/me")
    check("GET /auth/me", r, 200)

    # Documents
    print("\n── Documents ───────────────────────")
    r = client.get("/documents")
    check("GET /documents", r, 200)
    total = r.json().get("total", 0)
    print(f"     → {total} documents in library")

    # Upload a test TXT file
    test_content = b"""Employee Handbook

Notice Period Policy:
All employees are required to give 30 days written notice before resigning.
Senior employees (5+ years) must give 60 days notice.

Leave Policy:
- Annual leave: 20 days per year
- Sick leave: 10 days per year
- Maternity/Paternity: 12 weeks paid
"""
    r = client.post("/documents/upload",
        files={"file": ("test-handbook.txt", test_content, "text/plain")}
    )
    if check("POST /documents/upload", r, 201):
        doc_id = r.json()["id"]
        print(f"     → Document ID: {doc_id}, status: {r.json()['status']}")

        # Poll until ready (max 30s)
        import time
        for _ in range(15):
            time.sleep(2)
            r2 = client.get(f"/documents/{doc_id}")
            if r2.json()["status"] == "ready":
                print(f"     → Processing complete: {r2.json()['chunk_count']} chunks")
                break
            elif r2.json()["status"] == "failed":
                print("     ❌ Processing failed")
                break

        # Chat
        print("\n── Chat ────────────────────────────")
        r = client.post("/chat/ask", json={
            "question": "What is the notice period?",
            "document_ids": [doc_id]
        })
        if check("POST /chat/ask", r, 200):
            answer = r.json()["answer"]
            sources = r.json()["sources"]
            conv_id = r.json()["conversation_id"]
            print(f"     → Answer: {answer[:100]}...")
            print(f"     → Sources: {len(sources)}, Conv ID: {conv_id}")

            # Follow-up in same conversation
            r = client.post("/chat/ask", json={
                "question": "What about annual leave?",
                "conversation_id": conv_id
            })
            check("POST /chat/ask (follow-up)", r, 200)

        # History
        r = client.get("/chat/history")
        check("GET /chat/history", r, 200)

        # Analytics
        print("\n── Analytics ───────────────────────")
        r = client.get("/analytics")
        if check("GET /analytics", r, 200):
            d = r.json()
            print(f"     → docs={d['total_documents']}, questions={d['total_questions']}")

        # Cleanup: delete test document
        print("\n── Cleanup ─────────────────────────")
        r = client.delete(f"/documents/{doc_id}")
        check(f"DELETE /documents/{doc_id}", r, 204)

    print("\n✅ Tests complete!\n")


if __name__ == "__main__":
    run_tests()
