package com.rpg.soundscape;

import android.content.Context;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.zip.ZipFile;

/** Downloads the desktop library ZIP over Wi-Fi and imports it locally. */
public class TransferClient {
    /** Hard cap for the downloaded archive, aligned with the import limit. */
    private static final long MAX_DOWNLOAD_BYTES = LibraryStore.MAX_IMPORT_BYTES;

    public interface Callback {
        /** percent is 0..100, or -1 when the server did not send a length. */
        void onProgress(int percent);

        void onComplete(LibraryStore.ImportResult result);

        void onError(String message);
    }

    private final Context context;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean cancelled = false;
    private volatile HttpURLConnection activeConnection;

    public TransferClient(Context context) {
        this.context = context.getApplicationContext();
    }

    public void cancel() {
        cancelled = true;
        HttpURLConnection conn = activeConnection;
        if (conn != null) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
                // Best-effort abort during teardown
            }
        }
        executor.shutdownNow();
    }

    public void downloadAndImport(String url, Callback callback) {
        executor.execute(() -> {
            File zip = null;
            HttpURLConnection connection = null;
            try {
                if (cancelled || Thread.currentThread().isInterrupted()) {
                    return;
                }
                connection = (HttpURLConnection) new URL(url).openConnection();
                activeConnection = connection;
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(120000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("Accept", "application/zip");
                connection.setRequestProperty("Accept-Encoding", "identity");
                int code = connection.getResponseCode();
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IOException("Сервер вернул HTTP " + code);
                }

                long total = connection.getContentLengthLong();
                if (total <= 0) {
                    callback.onProgress(-1);
                }
                zip = File.createTempFile("rpg-library-", ".zip", context.getCacheDir());
                try (InputStream input = connection.getInputStream();
                     FileOutputStream output = new FileOutputStream(zip)) {
                    byte[] buffer = new byte[128 * 1024];
                    long downloaded = 0;
                    int lastPercent = -1;
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        if (cancelled || Thread.currentThread().isInterrupted()) {
                            return;
                        }
                        output.write(buffer, 0, read);
                        downloaded += read;
                        if (downloaded > MAX_DOWNLOAD_BYTES) {
                            throw new IOException("Библиотека слишком большая для переноса");
                        }
                        if (total > 0) {
                            int percent = (int) Math.min(100, downloaded * 100 / total);
                            if (percent != lastPercent) {
                                lastPercent = percent;
                                callback.onProgress(percent);
                            }
                        }
                    }
                }

                if (cancelled || Thread.currentThread().isInterrupted()) {
                    return;
                }
                LibraryStore store = new LibraryStore(context);
                LibraryStore.ImportResult result;
                // ZipInputStream alone accepts an archive cut off before its central directory.
                try (ZipFile checked = new ZipFile(zip);
                     InputStream input = new FileInputStream(zip)) {
                    if (checked.getEntry("manifest.json") == null) throw new IOException("Нет описания библиотеки");
                    result = store.importZip(input);
                }
                if (!cancelled) {
                    callback.onComplete(result);
                }
            } catch (Exception e) {
                if (!cancelled) {
                    callback.onError(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                }
            } finally {
                activeConnection = null;
                if (connection != null) {
                    connection.disconnect();
                }
                //noinspection ResultOfMethodCallIgnored
                if (zip != null) zip.delete();
                executor.shutdown();
            }
        });
    }
}
