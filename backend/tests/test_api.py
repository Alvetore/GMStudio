import asyncio
import io
import json
import os
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TEST_STORAGE = Path(tempfile.mkdtemp(prefix="rpg_soundscape_test_"))
os.environ["RPG_DATA_DIR"] = str(TEST_STORAGE)
os.environ["RPG_API_TOKEN"] = "test-token"

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

import app as backend  # noqa: E402  (must be imported after env setup)

TOKEN_HEADERS = {"X-RPG-Token": "test-token"}


@pytest.fixture()
def client():
    with TestClient(backend.app) as test_client:
        yield test_client


@pytest.fixture(scope="session", autouse=True)
def cleanup_storage():
    yield
    shutil.rmtree(TEST_STORAGE, ignore_errors=True)


def test_health_is_public(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_api_requires_token(client):
    response = client.get("/api/library")
    assert response.status_code == 401


def test_root_requires_token(client):
    response = client.get("/")
    assert response.status_code == 401


def test_index_page_is_always_revalidated(client):
    # index.html names content-hashed assets: a stale cached copy would keep
    # asking for files a newer build has replaced. Needs a built frontend.
    if not backend.STATIC_DIR.exists():
        pytest.skip("frontend build not present")

    response = client.get("/", headers=TOKEN_HEADERS)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-cache"

    # The hashed assets themselves stay cacheable.
    asset = next((backend.STATIC_DIR / "assets").glob("index-*.js"), None)
    if asset is not None:
        cached = client.get(f"/assets/{asset.name}", headers=TOKEN_HEADERS)
        assert cached.status_code == 200
        assert "no-cache" not in cached.headers.get("cache-control", "")


def test_token_query_sets_cookie_and_authorizes_api(client):
    # /api/info is enough: the middleware sets the HttpOnly cookie on any
    # authorized response, and the test does not require a built frontend.
    response = client.get("/api/info?token=test-token")
    assert response.status_code == 200
    assert "rpg_api_token" in response.cookies

    library = client.get("/api/library")
    assert library.status_code == 200
    assert isinstance(library.json(), list)


def test_api_version_matches_desktop_release(client):
    package = json.loads((BACKEND_DIR.parent / "package.json").read_text(encoding="utf-8-sig"))
    assert client.get("/api/info", headers=TOKEN_HEADERS).json()["version"] == package["version"]


def test_token_header_authorizes_api(client):
    response = client.get("/api/library", headers=TOKEN_HEADERS)
    assert response.status_code == 200


@pytest.mark.parametrize(
    "path",
    [
        "/api/audio/..%5C..%5Cpackage.json",
        "/api/audio/..%2F..%2Fpackage.json",
        "/api/audio/C:%5CWindows%5Cwin.ini",
    ],
)
def test_audio_path_traversal_is_blocked(client, path):
    response = client.get(path, headers=TOKEN_HEADERS)
    assert response.status_code == 404


def test_httponly_cookie_export_is_detected(tmp_path):
    cookie_file = tmp_path / "cookies.txt"
    cookie_file.write_text(
        "# Netscape HTTP Cookie File\n"
        "#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t0\tLOGIN_INFO\tabc\n"
        "#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tabc\n"
        "#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t0\tSSID\tabc\n",
        encoding="utf-8",
    )

    info = backend.inspect_cookie_file(cookie_file)
    assert info["cookie_count"] == 3
    assert info["has_login_info"] is True
    assert info["is_authenticated"] is True
    assert info["auth_status"] == "valid"


def test_preset_crud(client):
    payload = {
        "name": "Test scene",
        "description": "created by pytest",
        "category": "Custom",
        "icon": "beer",
        "slots": [
            {
                "slotIndex": 0,
                "title": "Campfire",
                "filename": "campfire_crackles.wav",
                "volume": 0.5,
                "loop": True,
                "active": True,
                "pan": 0.0,
                "playbackRate": 1.0,
            }
        ],
    }

    created = client.post("/api/presets", json=payload, headers=TOKEN_HEADERS)
    assert created.status_code == 200
    preset = created.json()
    assert preset["id"]
    assert preset["slots"][0]["filename"] == "campfire_crackles.wav"

    presets = client.get("/api/presets", headers=TOKEN_HEADERS).json()
    assert any(item["id"] == preset["id"] for item in presets)

    deleted = client.delete(f"/api/presets/{preset['id']}", headers=TOKEN_HEADERS)
    assert deleted.status_code == 200
    presets = client.get("/api/presets", headers=TOKEN_HEADERS).json()
    assert all(item["id"] != preset["id"] for item in presets)


def test_preset_rejects_invalid_slot_index(client):
    payload = {
        "name": "Broken scene",
        "slots": [{"slotIndex": 99, "volume": 0.5}],
    }
    response = client.post("/api/presets", json=payload, headers=TOKEN_HEADERS)
    assert response.status_code == 422


def test_upload_then_delete_track(client):
    fake_mp3 = b"ID3" + b"\x00" * 2048
    response = client.post(
        "/api/upload",
        headers=TOKEN_HEADERS,
        data={"category": "Local", "tags": "test,upload"},
        files={"file": ("pytest_track.mp3", fake_mp3, "audio/mpeg")},
    )
    assert response.status_code == 200
    track = response.json()
    assert track["filesize"] == len(fake_mp3)
    assert (backend.LIBRARY_DIR / track["filename"]).is_file()

    deleted = client.delete(f"/api/library/{track['id']}", headers=TOKEN_HEADERS)
    assert deleted.status_code == 200
    assert not (backend.LIBRARY_DIR / track["filename"]).exists()


def test_library_export_contains_audio_and_presets(client):
    fake_mp3 = b"ID3" + b"\x00" * 4096
    uploaded = client.post(
        "/api/upload",
        headers=TOKEN_HEADERS,
        data={"category": "Local", "tags": "export,test"},
        files={"file": ("pytest_export_track.mp3", fake_mp3, "audio/mpeg")},
    )
    assert uploaded.status_code == 200
    track = uploaded.json()

    preset = client.post(
        "/api/presets",
        json={
            "name": "Export scene",
            "slots": [{"slotIndex": 0, "filename": track["filename"], "volume": 0.8}],
        },
        headers=TOKEN_HEADERS,
    )
    assert preset.status_code == 200

    response = client.get("/api/library/export", headers=TOKEN_HEADERS)
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert int(response.headers["x-rpg-tracks"]) >= 1

    archive = zipfile.ZipFile(io.BytesIO(response.content))
    names = archive.namelist()
    assert "manifest.json" in names
    assert "library.json" in names
    assert "presets.json" in names
    assert f"audio/{track['filename']}" in names
    assert archive.read(f"audio/{track['filename']}") == fake_mp3
    # Java ZipInputStream on Android rejects ZIP_STORED entries with EXT descriptors.
    for info in archive.infolist():
        assert info.compress_type == zipfile.ZIP_DEFLATED

    manifest = json.loads(archive.read("manifest.json"))
    assert manifest["format"] == "rpg-soundscape-library"
    assert manifest["tracks"] >= 1
    assert manifest["presets"] >= 1

    exported_library = json.loads(archive.read("library.json"))
    assert any(item["id"] == track["id"] for item in exported_library)

    client.delete(f"/api/presets/{preset.json()['id']}", headers=TOKEN_HEADERS)
    client.delete(f"/api/library/{track['id']}", headers=TOKEN_HEADERS)


def test_initialize_presets_only_when_missing(monkeypatch, tmp_path):
    path = tmp_path / "presets.json"
    monkeypatch.setattr(backend, "PRESETS_FILE", path)
    backend.init_default_presets()
    assert backend.get_presets()
    for existing in ("[]", "[{"):
        path.write_text(existing, encoding="utf-8")
        backend.init_default_presets()
        assert path.read_text(encoding="utf-8") == existing


@pytest.mark.parametrize("filename,attr,endpoint", [
    ("presets.json", "PRESETS_FILE", "/api/presets"),
    ("library.json", "METADATA_FILE", "/api/library"),
])
def test_unreadable_json_blocks_mutation(client, monkeypatch, tmp_path, filename, attr, endpoint):
    path = tmp_path / filename
    monkeypatch.setattr(backend, attr, path)
    path.write_bytes(b'{"broken":')
    assert client.get(endpoint, headers=TOKEN_HEADERS).status_code == 500
    if attr == "PRESETS_FILE":
        response = client.post(endpoint, headers=TOKEN_HEADERS, json={"name": "New", "slots": []})
    else:
        before = set(backend.LIBRARY_DIR.iterdir())
        response = client.post("/api/upload", headers=TOKEN_HEADERS, files={"file": ("file.mp3", b"ID3")})
        assert set(backend.LIBRARY_DIR.iterdir()) == before
        assert not list(backend.INCOMING_DIR.iterdir())
    assert response.status_code == 500
    assert path.read_bytes() == b'{"broken":'


def test_library_scan_during_upload_sees_only_complete_tracks():
    before = backend.get_library()

    class Upload:
        filename = "race.mp3"
        chunks = iter([b"ID3", b"music", b""])

        async def read(self, size):
            assert backend.get_library() == before
            return next(self.chunks)

    track = asyncio.run(backend.upload_audio(Upload(), "Local", "test"))
    try:
        assert backend.get_library() == before + [track]
        assert (backend.LIBRARY_DIR / track["filename"]).read_bytes() == b"ID3music"
    finally:
        backend.delete_track(track["id"])


def test_zip_yields_before_finishing_a_large_track(monkeypatch, tmp_path):
    monkeypatch.setattr(backend, "LIBRARY_DIR", tmp_path)
    monkeypatch.setattr(backend, "METADATA_FILE", tmp_path / "library.json")
    audio = os.urandom(4 * 1024 * 1024)
    (tmp_path / "large.mp3").write_bytes(audio)
    sizes = []
    drain = backend._ChunkedZipWriter.drain

    def observe(writer):
        sizes.append(sum(map(len, writer._chunks)))
        yield from drain(writer)

    monkeypatch.setattr(backend._ChunkedZipWriter, "drain", observe)

    async def consume():
        return b"".join([part async for part in backend.export_library().body_iterator])

    with zipfile.ZipFile(io.BytesIO(asyncio.run(consume()))) as archive:
        assert archive.read("audio/large.mp3") == audio
    assert max(sizes) < len(audio) // 2


def test_youtube_info_rejects_non_http_url(client):
    response = client.post(
        "/api/youtube/info",
        json={"url": "file:///C:/Windows/win.ini"},
        headers=TOKEN_HEADERS,
    )
    assert response.status_code == 400


def test_websocket_relays_remote_command_to_host():
    host_client = TestClient(backend.app, client=("127.0.0.1", 50100))
    remote_client = TestClient(backend.app, client=("192.168.1.50", 50101))

    with host_client.websocket_connect("/ws?role=host&token=test-token") as host_ws:
        with remote_client.websocket_connect("/ws?role=remote&token=test-token") as remote_ws:
            remote_ws.send_json(
                {"type": "command", "command": {"type": "togglePlay", "slotIndex": 3}}
            )
            forwarded = host_ws.receive_json()
            assert forwarded["type"] == "command"
            assert forwarded["command"]["type"] == "togglePlay"
            assert forwarded["command"]["slotIndex"] == 3

            host_ws.send_json(
                {
                    "type": "state",
                    "state": {
                        "channels": [{"id": 0, "title": "Track", "isPlaying": True}],
                        "masterVolume": 0.5,
                        "masterMuted": False,
                    },
                }
            )
            state_message = None
            for _ in range(5):
                candidate = remote_ws.receive_json()
                if candidate.get("type") == "state":
                    state_message = candidate
                    break
            assert state_message is not None
            assert state_message["state"]["masterVolume"] == 0.5


def test_remote_cannot_connect_as_host():
    remote_client = TestClient(backend.app, client=("192.168.1.50", 50102))
    with pytest.raises(Exception):
        with remote_client.websocket_connect("/ws?role=host&token=test-token"):
            pass


def test_websocket_requires_token():
    local_client = TestClient(backend.app, client=("127.0.0.1", 50103))
    with pytest.raises(Exception):
        with local_client.websocket_connect("/ws?role=host"):
            pass


def test_lifespan_shutdown_kills_active_downloads():
    import subprocess
    import time

    proc = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    task_id = "pytest-shutdown-task"
    try:
        with TestClient(backend.app) as test_client:
            assert test_client.get("/health").status_code == 200
            backend.download_tasks[task_id] = {"status": "downloading", "cancelled": False}
            backend.active_download_processes[task_id] = proc

        deadline = time.time() + 5.0
        while proc.poll() is None and time.time() < deadline:
            time.sleep(0.05)

        assert proc.poll() is not None
        assert task_id not in backend.active_download_processes
        assert backend.download_tasks[task_id]["cancelled"] is True
        assert backend.download_tasks[task_id]["status"] == "cancelled"
    finally:
        backend.active_download_processes.pop(task_id, None)
        backend.download_tasks.pop(task_id, None)
        if proc.poll() is None:
            proc.kill()
            proc.wait(timeout=2)
