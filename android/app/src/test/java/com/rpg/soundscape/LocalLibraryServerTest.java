package com.rpg.soundscape;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertThrows;

import android.content.Context;

import androidx.test.core.app.ApplicationProvider;

import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.file.Files;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import fi.iki.elonen.NanoHTTPD;
import org.robolectric.Robolectric;
import org.robolectric.android.controller.ActivityController;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class LocalLibraryServerTest {
    private LocalLibraryServer server;
    private String baseUrl;
    private String localToken;

    @Before
    public void setUp() throws IOException {
        Context context = ApplicationProvider.getApplicationContext();
        server = new LocalLibraryServer(context, 0);
        server.start(1000, false);
        baseUrl = "http://127.0.0.1:" + server.getListeningPort();
        localToken = server.getLocalToken();
    }

    @After
    public void tearDown() {
        if (server != null) {
            server.stop();
        }
    }

    @Test
    public void servesInfoAndBundledFrontend() throws Exception {
        String info = read(new URL(baseUrl + "/api/info"), localToken);
        assertEquals(BuildConfig.VERSION_NAME, new JSONObject(info).getString("version"));
        assertTrue(info.contains("\"mode\":\"local\""));
        assertTrue(info.contains("\"status\":\"online\""));

        String index = read(new URL(baseUrl + "/"), localToken);
        assertTrue(index.contains("id=\"root\""));
    }

    @Test
    public void apiRequiresLocalToken() throws Exception {
        HttpURLConnection unauthorized =
                (HttpURLConnection) new URL(baseUrl + "/api/info").openConnection();
        assertEquals(401, unauthorized.getResponseCode());

        String info = read(new URL(baseUrl + "/api/info"), localToken);
        assertTrue(info.contains("\"mode\":\"local\""));
    }

    @Test
    public void fallbackPortStillRequiresCredentialsAndServesBundledIndex() throws Exception {
        assertTrue(server.getListeningPort() != LocalLibraryServer.UI_PORT);
        assertTrue(read(server.serveStatic("/").getData()).contains("id=\"root\""));
        HttpURLConnection unauthenticated = (HttpURLConnection) new URL(baseUrl + "/api/presets").openConnection();
        unauthenticated.setRequestProperty("Cookie", "rpg_local_token=invalid");
        assertEquals(401, unauthenticated.getResponseCode());
        HttpURLConnection paired = (HttpURLConnection) new URL(baseUrl + "/api/presets").openConnection();
        paired.setRequestProperty("Cookie", "rpg_local_token=" + localToken);
        assertEquals(200, paired.getResponseCode());
    }

    @Test
    public void acceptsOnlyLocalOrPrivateHostsWithoutConfirmation() {
        assertTrue(MainActivity.isLocalOrPrivateHost("192.168.0.2"));
        assertTrue(MainActivity.isLocalOrPrivateHost("10.0.2.2"));
        assertTrue(MainActivity.isLocalOrPrivateHost("172.16.0.1"));
        assertTrue(MainActivity.isLocalOrPrivateHost("172.31.255.254"));
        assertTrue(MainActivity.isLocalOrPrivateHost("127.0.0.1"));
        assertTrue(MainActivity.isLocalOrPrivateHost("localhost"));
        assertFalse(MainActivity.isLocalOrPrivateHost("8.8.8.8"));
        assertFalse(MainActivity.isLocalOrPrivateHost("172.32.0.1"));
        assertFalse(MainActivity.isLocalOrPrivateHost("example.com"));
    }

    @Test
    public void uploadsListsAndStreamsAudioWithRange() throws Exception {
        String boundary = "----RPGSoundscapeTestBoundary";
        byte[] upload = multipartBody(boundary);
        HttpURLConnection connection = (HttpURLConnection) new URL(baseUrl + "/api/upload").openConnection();
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setRequestProperty("X-RPG-Token", localToken);
        connection.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
        connection.setFixedLengthStreamingMode(upload.length);
        try (OutputStream output = connection.getOutputStream()) {
            output.write(upload);
        }
        assertEquals(200, connection.getResponseCode());
        String trackJson = read(connection.getInputStream());
        JSONObject track = new JSONObject(trackJson);
        String filename = track.getString("filename");
        assertNotNull(track.getString("id"));

        String library = read(new URL(baseUrl + "/api/library"), localToken);
        assertTrue(library.contains(filename));
        assertTrue(library.contains("Test track"));

        HttpURLConnection audio = (HttpURLConnection) new URL(
                baseUrl + "/api/audio/" + filename).openConnection();
        audio.setRequestProperty("X-RPG-Token", localToken);
        audio.setRequestProperty("Range", "bytes=0-9");
        assertEquals(206, audio.getResponseCode());
        assertEquals("bytes 0-9/4096", audio.getHeaderField("Content-Range"));
        try (InputStream input = audio.getInputStream()) {
            byte[] chunk = new byte[10];
            int read = input.read(chunk);
            assertEquals(10, read);
        }

        HttpURLConnection delete = (HttpURLConnection) new URL(
                baseUrl + "/api/library/" + track.getString("id")).openConnection();
        delete.setRequestMethod("DELETE");
        delete.setRequestProperty("X-RPG-Token", localToken);
        assertEquals(200, delete.getResponseCode());
    }

    @Test
    public void importsDesktopLibraryZip() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        LibraryStore store = new LibraryStore(context);
        LibraryStore.ImportResult result = store.importZip(
                new ByteArrayInputStream(libraryZip()));
        assertTrue(result.tracks >= 1);
        assertTrue(result.presets >= 1);
        assertEquals(1, result.audioFiles);
        assertNotNull(store.getAudioFile("imported.mp3"));
        assertTrue(store.getTracks().toString().contains("Imported Track"));
        assertTrue(store.getPresets().toString().contains("Remote scene"));
    }

    @Test
    public void transfersLibraryFromDesktopHttpEndpoint() throws Exception {
        final byte[] zip = libraryZip();
        NanoHTTPD desktop = new NanoHTTPD("127.0.0.1", 0) {
            @Override
            public Response serve(IHTTPSession session) {
                return newFixedLengthResponse(
                        Response.Status.OK,
                        "application/zip",
                        new ByteArrayInputStream(zip),
                        zip.length);
            }
        };
        desktop.start(1000, false);

        CountDownLatch finished = new CountDownLatch(1);
        AtomicReference<LibraryStore.ImportResult> result = new AtomicReference<>();
        AtomicReference<String> error = new AtomicReference<>();
        String url = "http://127.0.0.1:" + desktop.getListeningPort()
                + "/api/library/export?token=test&transfer=library";
        try {
            new TransferClient(ApplicationProvider.getApplicationContext())
                    .downloadAndImport(url, new TransferClient.Callback() {
                        @Override
                        public void onProgress(int percent) {
                        }

                        @Override
                        public void onComplete(LibraryStore.ImportResult imported) {
                            result.set(imported);
                            finished.countDown();
                        }

                        @Override
                        public void onError(String message) {
                            error.set(message);
                            finished.countDown();
                        }
                    });
            assertTrue(finished.await(15, TimeUnit.SECONDS));
            assertEquals(null, error.get());
            assertNotNull(result.get());
            assertEquals(1, result.get().audioFiles);
        } finally {
            desktop.stop();
        }
    }

    @Test
    public void activityDestroyStopsLocalLibraryServer() {
        ActivityController<MainActivity> controller = Robolectric.buildActivity(MainActivity.class)
                .create()
                .start()
                .resume();
        MainActivity activity = controller.get();
        LocalLibraryServer localServer = activity.getLocalServerForTest();
        if (localServer != null) {
            assertTrue(localServer.isAlive());
        }
        controller.pause().stop().destroy();
        if (localServer != null) {
            assertFalse(localServer.isAlive());
        }
        assertEquals(null, activity.getLocalServerForTest());
    }

    @Test
    public void cancellingTransferAbortsWithoutErrorCallback() throws Exception {
        CountDownLatch requestArrived = new CountDownLatch(1);
        CountDownLatch releaseServer = new CountDownLatch(1);
        NanoHTTPD slowServer = new NanoHTTPD("127.0.0.1", 0) {
            @Override
            public Response serve(IHTTPSession session) {
                requestArrived.countDown();
                try {
                    releaseServer.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException ignored) {
                    Thread.currentThread().interrupt();
                }
                return newFixedLengthResponse(Response.Status.OK, "application/zip", "");
            }
        };
        slowServer.start(1000, false);

        AtomicBoolean completed = new AtomicBoolean(false);
        AtomicBoolean errored = new AtomicBoolean(false);
        TransferClient client = new TransferClient(ApplicationProvider.getApplicationContext());
        String url = "http://127.0.0.1:" + slowServer.getListeningPort()
                + "/api/library/export?token=test&transfer=library";
        try {
            client.downloadAndImport(url, new TransferClient.Callback() {
                @Override
                public void onProgress(int percent) {
                }

                @Override
                public void onComplete(LibraryStore.ImportResult imported) {
                    completed.set(true);
                }

                @Override
                public void onError(String message) {
                    errored.set(true);
                }
            });
            assertTrue(requestArrived.await(5, TimeUnit.SECONDS));
            client.cancel();
            releaseServer.countDown();
            Thread.sleep(150);
            assertFalse(completed.get());
            assertFalse(errored.get());
        } finally {
            releaseServer.countDown();
            slowServer.stop();
        }
    }

    @Test
    public void truncatedZipImportDeletesTemporaryPartFile() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        LibraryStore store = new LibraryStore(context);

        ByteArrayOutputStream zipBytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(zipBytes)) {
            zip.putNextEntry(new ZipEntry("audio/broken_transfer.mp3"));
            byte[] payload = new byte[128 * 1024];
            new java.util.Random(42).nextBytes(payload);
            zip.write(payload);
            zip.closeEntry();
        }
        byte[] full = zipBytes.toByteArray();
        byte[] truncated = new byte[Math.max(64, full.length / 2)];
        System.arraycopy(full, 0, truncated, 0, truncated.length);

        boolean threw = false;
        try {
            store.importZip(new ByteArrayInputStream(truncated));
        } catch (IOException expected) {
            threw = true;
        }
        assertTrue(threw);
        assertFalse(new java.io.File(store.getAudioDir(), "broken_transfer.mp3.part").exists());
    }

    @Test
    public void unsuccessfulPresetWriteIsReportedAndKeepsOriginal() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        LibraryStore store = new LibraryStore(context);
        store.savePreset(new JSONObject("{\"name\":\"Original\",\"slots\":[]}"));
        String old = store.getPresets().toString();
        File temp = new File(context.getFilesDir(), "local/data/presets.json.tmp");
        assertTrue(temp.mkdir());
        assertThrows(IOException.class, () -> store.savePreset(
                new JSONObject("{\"name\":\"Failed\",\"slots\":[]}")));
        assertEquals(old, store.getPresets().toString());
    }

    @Test
    public void invalidPresetsAndUnreadableMetadataCannotReplaceGoodData() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        LibraryStore store = new LibraryStore(context);
        assertThrows(IllegalArgumentException.class, () -> store.savePreset(new JSONObject("{\"name\":\"No slots\"}")));
        assertThrows(IllegalArgumentException.class, () -> store.savePreset(
                new JSONObject("{\"name\":\"Bad slot\",\"slots\":[{\"slotIndex\":16}]}")));
        File presets = new File(context.getFilesDir(), "local/data/presets.json");
        Files.write(presets.toPath(), new byte[]{'['});
        assertThrows(IOException.class, () -> store.savePreset(
                new JSONObject("{\"name\":\"Valid\",\"slots\":[]}")));
        assertEquals(1, presets.length());
    }

    @Test
    public void badArchiveDoesNotReplaceAnyAudioOrMetadata() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        LibraryStore store = new LibraryStore(context);
        store.importZip(new ByteArrayInputStream(libraryZip()));
        File original = store.getAudioFile("imported.mp3");
        String oldTracks = store.getTracks().toString();
        String oldPresets = store.getPresets().toString();
        assertThrows(IOException.class, () -> store.importZip(
                new ByteArrayInputStream("<html>wrong response</html>".getBytes(StandardCharsets.UTF_8))));
        for (String scenes : new String[]{"[]", "[{\"name\":\"no slots\"}]"}) {
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
                put(zip, "manifest.json", "{\"format\":\"rpg-soundscape-library\",\"version\":1,\"tracks\":1}");
                put(zip, "library.json", "[{\"id\":\"remote-1\",\"filename\":\"imported.mp3\"}]");
                put(zip, "audio/imported.mp3", "replacement");
                put(zip, "presets.json", scenes);
                if (scenes.equals("[]")) put(zip, "audio/other.mp3", "unlisted");
            }
            assertThrows(IOException.class, () -> store.importZip(new ByteArrayInputStream(bytes.toByteArray())));
            assertEquals(4096, original.length());
            assertEquals(oldTracks, store.getTracks().toString());
            assertEquals(oldPresets, store.getPresets().toString());
            assertFalse(store.getAudioFile("other.mp3").exists());
        }
    }

    @Test
    public void mismatchedAudioSizeCannotReplaceAnExistingTrack() throws Exception {
        LibraryStore store = new LibraryStore(ApplicationProvider.getApplicationContext());
        store.importZip(new ByteArrayInputStream(libraryZip()));
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(bytes)) {
            put(zip, "manifest.json", "{\"format\":\"rpg-soundscape-library\",\"version\":1,\"tracks\":1}");
            put(zip, "library.json", "[{\"id\":\"remote-1\",\"filename\":\"imported.mp3\",\"filesize\":4096}]");
            put(zip, "audio/imported.mp3", "short");
            put(zip, "presets.json", "[]");
        }
        assertThrows(IOException.class, () -> store.importZip(new ByteArrayInputStream(bytes.toByteArray())));
        assertEquals(4096, store.getAudioFile("imported.mp3").length());
        assertTrue(store.getTracks().toString().contains("Imported Track"));
    }

    @Test
    public void interruptedPublishRestoresOldFilesAndRemovesNewOnes() throws Exception {
        Context context = ApplicationProvider.getApplicationContext();
        LibraryStore store = new LibraryStore(context);
        File pending = new File(context.getFilesDir(), "local/.import-pending");
        assertTrue(new File(pending, "old").mkdirs());
        assertTrue(new File(pending, "created").mkdirs());
        Files.write(new File(pending, "old/original.mp3").toPath(), new byte[]{1, 2});
        Files.write(store.getAudioFile("original.mp3").toPath(), new byte[]{3});
        Files.write(new File(pending, "created/new.wav").toPath(), new byte[0]);
        Files.write(store.getAudioFile("new.wav").toPath(), new byte[]{4});
        LibraryStore reopened = new LibraryStore(context);
        assertEquals(2, reopened.getAudioFile("original.mp3").length());
        assertFalse(reopened.getAudioFile("new.wav").exists());
        assertFalse(pending.exists());
    }

    private static byte[] libraryZip() throws IOException {
        ByteArrayOutputStream zipBytes = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(zipBytes)) {
            put(zip, "manifest.json",
                    "{\"format\":\"rpg-soundscape-library\",\"version\":1,\"tracks\":1}");
            put(zip, "library.json",
                    "[{\"id\":\"remote-1\",\"title\":\"Imported Track\","
                            + "\"filename\":\"imported.mp3\",\"duration\":0,"
                            + "\"category\":\"YouTube\",\"tags\":[\"remote\"],"
                            + "\"source\":\"youtube\",\"filesize\":4096,"
                            + "\"date_added\":\"2026-11-08T00:00:00\"}]");
            put(zip, "presets.json",
                    "[{\"id\":\"remote-preset\",\"name\":\"Remote scene\","
                            + "\"slots\":[{\"slotIndex\":0,\"filename\":\"imported.mp3\","
                            + "\"volume\":0.8,\"active\":true}]}]");
            zip.putNextEntry(new ZipEntry("audio/imported.mp3"));
            byte[] audio = new byte[4096];
            audio[0] = 'I';
            audio[1] = 'D';
            audio[2] = '3';
            zip.write(audio);
            zip.closeEntry();
        }
        return zipBytes.toByteArray();
    }

    private static void put(ZipOutputStream zip, String name, String value) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(value.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private static byte[] multipartBody(String boundary) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        write(out, "--" + boundary + "\r\n");
        write(out, "Content-Disposition: form-data; name=\"filename\"\r\n\r\n");
        write(out, "test_track.mp3\r\n");
        write(out, "--" + boundary + "\r\n");
        write(out, "Content-Disposition: form-data; name=\"category\"\r\n\r\n");
        write(out, "Local\r\n");
        write(out, "--" + boundary + "\r\n");
        write(out, "Content-Disposition: form-data; name=\"tags\"\r\n\r\n");
        write(out, "unit,test\r\n");
        write(out, "--" + boundary + "\r\n");
        write(out, "Content-Disposition: form-data; name=\"file\"; filename=\"test_track.mp3\"\r\n");
        write(out, "Content-Type: audio/mpeg\r\n\r\n");
        byte[] audio = new byte[4096];
        audio[0] = 'I';
        audio[1] = 'D';
        audio[2] = '3';
        out.write(audio);
        write(out, "\r\n--" + boundary + "--\r\n");
        return out.toByteArray();
    }

    private static void write(OutputStream out, String value) throws IOException {
        out.write(value.getBytes(StandardCharsets.UTF_8));
    }

    private static String read(URL url, String token) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setRequestProperty("X-RPG-Token", token);
        try (InputStream input = connection.getInputStream()) {
            return new String(readAll(input), StandardCharsets.UTF_8);
        }
    }

    private static String read(InputStream input) throws IOException {
        return new String(readAll(input), StandardCharsets.UTF_8);
    }

    private static byte[] readAll(InputStream input) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int read;
        while ((read = input.read(buffer)) != -1) {
            out.write(buffer, 0, read);
        }
        return out.toByteArray();
    }
}
