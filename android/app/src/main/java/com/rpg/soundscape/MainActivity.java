package com.rpg.soundscape;

import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;

import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;

import org.json.JSONObject;

import java.io.IOException;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {
    private static final int FILE_CHOOSER_REQUEST = 2001;
    private static final int SAVE_FILE_REQUEST = 2002;
    private static final String PREFS = "rpg_android";
    private static final String PREF_LAST_PC = "last_pc_url";

    private WebView webView;
    private LocalLibraryServer server;
    private SharedPreferences prefs;
    private String mode = "local";
    private String scanPurpose = "remote";
    private ValueCallback<Uri[]> filePathCallback;
    private PendingSave pendingSave;
    private TransferClient activeTransfer;
    private AlertDialog activeDialog;
    private int pendingLibraryUpdate = -1;
    private boolean pendingOpenLibrary = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        // NanoHTTPD stores multipart uploads under java.io.tmpdir. Point it at
        // the app cache so uploads never depend on an unwritable system path.
        java.io.File cache = getCacheDir();
        if (cache != null) {
            if (!cache.exists()) {
                //noinspection ResultOfMethodCallIgnored
                cache.mkdirs();
            }
            System.setProperty("java.io.tmpdir", cache.getAbsolutePath());
        }

        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        getWindow().setStatusBarColor(Color.parseColor("#090c13"));
        getWindow().setNavigationBarColor(Color.parseColor("#090c13"));

        startLocalServer();
        if (server == null) {
            showDialog(new AlertDialog.Builder(this)
                    .setTitle("Ошибка запуска")
                    .setMessage("Не удалось запустить локальный сервер библиотеки.")
                    .setPositiveButton("Закрыть", (dialog, which) -> finish())
                    .setCancelable(false)
                    .create());
            return;
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0c0e14"));
        configureWebView();
        setContentView(webView);
        loadLocalLibrary();
    }

    private void startLocalServer() {
        try {
            server = new LocalLibraryServer(this, LocalLibraryServer.UI_PORT);
            server.start(5000, false);
        } catch (Exception first) {
            try {
                server = new LocalLibraryServer(this, 0);
                server.start(5000, false);
            } catch (Exception second) {
                server = null;
            }
        }
    }

    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " GMStudioAndroid/" + BuildConfig.VERSION_NAME);

        webView.addJavascriptInterface(new AndroidBridge(), "RPGAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                LocalLibraryServer local = server;
                if (local == null || local.getListeningPort() == LocalLibraryServer.UI_PORT
                        || !"http".equals(url.getScheme()) || !"127.0.0.1".equals(url.getHost())
                        || url.getPort() != LocalLibraryServer.UI_PORT) {
                    return null;
                }
                // Never contact the unrelated process occupying the UI port.
                // Only bundled assets are served here. REST uses the live port.
                fi.iki.elonen.NanoHTTPD.Response response = local.serveStatic(url.getPath());
                String mime = response.getMimeType().split(";")[0];
                return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null,
                        response.getStatus().getRequestStatus(), response.getStatus().getDescription(),
                        java.util.Collections.singletonMap("Cache-Control", "no-store"), response.getData());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return openExternalIfNeeded(request.getUrl());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return openExternalIfNeeded(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (pendingLibraryUpdate >= 0) {
                    int tracks = pendingLibraryUpdate;
                    pendingLibraryUpdate = -1;
                    // Let React mount and register its transfer event handler.
                    view.postDelayed(() -> notifyLibraryUpdated(tracks), 800);
                }
                if (pendingOpenLibrary) {
                    view.postDelayed(() -> {
                        if (webView != null && pendingOpenLibrary) {
                            webView.evaluateJavascript(
                                    "window.dispatchEvent(new Event('rpg-android-open-library'))", null);
                            pendingOpenLibrary = false;
                        }
                    }, 900);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                // Follow the page's accept list: the player asks for several
                // audio files, the tracker backup and preset import for one JSON.
                String mimeType = PickerTypes.mimeType(
                        params == null ? null : params.getAcceptTypes());
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mimeType);
                if (params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                try {
                    startActivityForResult(
                            Intent.createChooser(intent, PickerTypes.isAudio(mimeType)
                                    ? "Выберите аудиофайлы" : "Выберите файл"),
                            FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Не найдено приложение для выбора файлов",
                            Toast.LENGTH_SHORT).show();
                    return false;
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                if (!url.startsWith("http://") && !url.startsWith("https://")) {
                    return;
                }
                try {
                    DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
                    String filename = android.webkit.URLUtil.guessFileName(
                            url, contentDisposition, mimeType);
                    request.setTitle(filename);
                    request.setNotificationVisibility(
                            DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                    request.setDestinationInExternalPublicDir(
                            Environment.DIRECTORY_DOWNLOADS, filename);
                    DownloadManager manager =
                            (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                    if (manager != null) {
                        manager.enqueue(request);
                        Toast.makeText(MainActivity.this,
                                "Загрузка началась: " + filename, Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this,
                            "Не удалось скачать файл", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private boolean openExternalIfNeeded(Uri uri) {
        if (uri == null) {
            return true;
        }
        String scheme = uri.getScheme();
        if (scheme == null) {
            return true;
        }
        if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception ignored) {
                // no app can handle this scheme
            }
            return true;
        }
        String targetHost = uri.getHost();
        String currentHost = null;
        if (webView.getUrl() != null) {
            currentHost = Uri.parse(webView.getUrl()).getHost();
        }
        if (targetHost != null && (targetHost.equals(currentHost)
                || "127.0.0.1".equals(targetHost)
                || "localhost".equals(targetHost))) {
            return false;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // keep the page usable even without a browser
        }
        return true;
    }

    private void loadLocalLibrary() {
        mode = "local";
        if (server == null) {
            return;
        }
        webView.loadUrl(LocalLibraryServer.UI_ORIGIN + "/#rpg_token=" + server.getLocalToken());
    }

    private void loadRemote(String rawUrl) {
        loadRemote(rawUrl, false);
    }

    private void loadRemote(String rawUrl, boolean allowExternal) {
        String url = rawUrl == null ? "" : rawUrl.trim();
        if (url.isEmpty()) {
            return;
        }
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "http://" + url;
        }
        try {
            URI parsed = new URI(url);
            if (parsed.getHost() == null) {
                throw new IllegalArgumentException("Нет адреса компьютера");
            }
            if (!allowExternal && !isLocalOrPrivateHost(parsed.getHost())) {
                final String externalUrl = url;
                showDialog(new AlertDialog.Builder(this)
                        .setTitle("Внешний адрес")
                        .setMessage("Адрес «" + parsed.getHost() + "» не похож на локальную "
                                + "сеть.\n\nПодключаться к внешнему серверу?")
                        .setPositiveButton("Продолжить",
                                (dialog, which) -> loadRemote(externalUrl, true))
                        .setNegativeButton("Отмена", null)
                        .create());
                return;
            }
            if (!url.contains("token=")) {
                Toast.makeText(this, "В ссылке нет токена доступа", Toast.LENGTH_LONG).show();
                return;
            }
            if (!url.contains("role=")) {
                url += (url.contains("?") ? "&" : "?") + "role=remote";
            }
            mode = "remote";
            prefs.edit().putString(PREF_LAST_PC, url).apply();
            webView.loadUrl(url);
        } catch (Exception e) {
            Toast.makeText(this, "Некорректная ссылка: " + e.getMessage(),
                    Toast.LENGTH_LONG).show();
        }
    }

    static boolean isLocalOrPrivateHost(String host) {
        if (host == null) {
            return false;
        }
        String value = host.toLowerCase(Locale.US);
        if (value.equals("localhost") || value.endsWith(".local")) {
            return true;
        }
        if (value.startsWith("[") && value.endsWith("]")) {
            value = value.substring(1, value.length() - 1);
        }
        if (value.contains(":")) {
            return value.equals("::1")
                    || value.startsWith("fe80:")
                    || value.startsWith("fc")
                    || value.startsWith("fd");
        }
        String[] parts = value.split("\\.");
        if (parts.length != 4) {
            return false;
        }
        try {
            int a = Integer.parseInt(parts[0]);
            int b = Integer.parseInt(parts[1]);
            return a == 10
                    || a == 127
                    || (a == 192 && b == 168)
                    || (a == 172 && b >= 16 && b <= 31)
                    || (a == 169 && b == 254);
        } catch (NumberFormatException e) {
            return false;
        }
    }

    private void startScanner(String purpose, String prompt) {
        scanPurpose = purpose;
        new IntentIntegrator(this)
                .setDesiredBarcodeFormats(IntentIntegrator.QR_CODE)
                .setPrompt(prompt)
                .setBeepEnabled(false)
                .setOrientationLocked(false)
                .setBarcodeImageEnabled(false)
                .initiateScan();
    }

    private void startTransfer(String url) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int padding = Math.round(20 * getResources().getDisplayMetrics().density);
        box.setPadding(padding, padding, padding, padding);

        TextView message = new TextView(this);
        message.setText("Подключение к компьютеру...");
        ProgressBar progress = new ProgressBar(
                this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setIndeterminate(true);
        box.addView(message);
        box.addView(progress, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        if (activeTransfer != null) {
            activeTransfer.cancel();
        }
        final TransferClient transfer = new TransferClient(this);
        activeTransfer = transfer;

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Перенос библиотеки")
                .setView(box)
                .setCancelable(false)
                .create();
        showDialog(dialog);

        transfer.downloadAndImport(url, new TransferClient.Callback() {
            @Override
            public void onProgress(int percent) {
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed() || activeTransfer != transfer) {
                        return;
                    }
                    if (percent < 0) {
                        progress.setIndeterminate(true);
                        message.setText("Скачивание библиотеки...");
                    } else {
                        progress.setIndeterminate(false);
                        progress.setProgress(percent);
                        message.setText("Скачивание библиотеки: " + percent + "%");
                    }
                });
            }

            @Override
            public void onComplete(LibraryStore.ImportResult result) {
                runOnUiThread(() -> {
                    if (activeTransfer == transfer) {
                        activeTransfer = null;
                    }
                    dismissDialog(dialog);
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    showTransferResult(result);
                });
            }

            @Override
            public void onError(String error) {
                runOnUiThread(() -> {
                    if (activeTransfer == transfer) {
                        activeTransfer = null;
                    }
                    dismissDialog(dialog);
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    showDialog(new AlertDialog.Builder(MainActivity.this)
                            .setTitle("Не удалось перенести библиотеку")
                            .setMessage(error + "\n\nПроверьте, что ПК включён, приложение запущено, "
                                    + "телефон и компьютер в одной Wi-Fi сети, а QR-код свежий.")
                            .setPositiveButton("Понятно", null)
                            .create());
                });
            }
        });
    }

    private void showTransferResult(LibraryStore.ImportResult result) {
        String text = "Треков: " + result.tracks
                + "\nАудиофайлов: " + result.audioFiles
                + "\nСцен: " + result.presets;
        boolean alreadyLocal = "local".equals(mode)
                && webView != null
                && server != null
                && webView.getUrl() != null
                && webView.getUrl().startsWith(LocalLibraryServer.UI_ORIGIN + "/");
        if (alreadyLocal) {
            // Avoid same-document #fragment navigation which may skip onPageFinished on WebView.
            pendingLibraryUpdate = -1;
            notifyLibraryUpdated(result.tracks);
        } else {
            pendingLibraryUpdate = result.tracks;
            loadLocalLibrary();
        }
        showDialog(new AlertDialog.Builder(this)
                .setTitle("Библиотека перенесена")
                .setMessage(text)
                .setPositiveButton("Открыть библиотеку", (dialog, which) -> openLibraryTab())
                .setNegativeButton("Позже", null)
                .create());
    }

    private void openLibraryTab() {
        if (webView == null) {
            return;
        }
        if (pendingLibraryUpdate < 0) {
            pendingOpenLibrary = false;
            webView.evaluateJavascript(
                    "window.dispatchEvent(new Event('rpg-android-open-library'))", null);
            return;
        }
        pendingOpenLibrary = true;
        webView.postDelayed(() -> {
            if (webView != null && pendingOpenLibrary) {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new Event('rpg-android-open-library'))", null);
                pendingOpenLibrary = false;
            }
        }, 900);
    }

    private void notifyLibraryUpdated(int tracks) {
        if (webView == null) {
            return;
        }
        String script = "window.dispatchEvent(new CustomEvent('rpg-android-library-updated',"
                + "{detail:{tracks:" + tracks + "}}));";
        webView.evaluateJavascript(script, null);
    }

    /**
     * WebView cannot save a Blob or data: URL opened through {@code <a download>},
     * so the page hands the file to this "Save as" dialog instead (the name is
     * pre-filled) and gets the outcome as an "rpg-android-saved" event.
     */
    private void startSaveDialog(String id, String name, String mimeType, byte[] content) {
        if (pendingSave != null) {
            reportSaveResult(pendingSave.id, false);
        }
        pendingSave = new PendingSave(id, name, content);
        String type = mimeType == null ? "" : mimeType.trim();
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(type.isEmpty() ? "application/octet-stream" : type);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(intent, SAVE_FILE_REQUEST);
        } catch (Exception e) {
            pendingSave = null;
            Toast.makeText(this, "Не удалось открыть диалог сохранения файла",
                    Toast.LENGTH_SHORT).show();
            reportSaveResult(id, false);
        }
    }

    private void writeSavedFile(PendingSave save, Uri target) {
        new Thread(() -> {
            String error = null;
            // "wt" truncates a chosen existing file instead of leaving its old tail.
            try (OutputStream output = getContentResolver().openOutputStream(target, "wt")) {
                if (output == null) {
                    throw new IOException("нет доступа к файлу");
                }
                output.write(save.content);
            } catch (Exception e) {
                error = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            }
            final String failure = error;
            runOnUiThread(() -> {
                Toast.makeText(this, failure == null
                                ? "Сохранено: " + save.name
                                : "Не удалось сохранить файл: " + failure,
                        Toast.LENGTH_LONG).show();
                reportSaveResult(save.id, failure == null);
            });
        }, "rpg-save-file").start();
    }

    private void reportSaveResult(String id, boolean ok) {
        if (webView == null) {
            return;
        }
        String script = "window.dispatchEvent(new CustomEvent('rpg-android-saved',{detail:{"
                + "id:" + JSONObject.quote(id) + ",ok:" + ok + "}}));";
        webView.evaluateJavascript(script, null);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == SAVE_FILE_REQUEST) {
            PendingSave save = pendingSave;
            pendingSave = null;
            Uri target = resultCode == RESULT_OK && data != null ? data.getData() : null;
            if (save == null) {
                return;
            }
            if (target != null) {
                writeSavedFile(save, target);
            } else {
                reportSaveResult(save.id, false);
            }
            return;
        }
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }

        IntentResult scanResult = IntentIntegrator.parseActivityResult(requestCode, resultCode, data);
        if (scanResult != null) {
            String contents = scanResult.getContents();
            if (contents != null && !contents.trim().isEmpty()) {
                String value = contents.trim();
                if ("transfer".equals(scanPurpose)
                        || value.contains("transfer=library")
                        || value.contains("/api/library/export")) {
                    startTransfer(value);
                } else {
                    loadRemote(value);
                }
            }
            scanPurpose = "remote";
            return;
        }

        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        if (!"local".equals(mode)) {
            loadLocalLibrary();
            return;
        }
        super.onBackPressed();
    }

    private void showDialog(AlertDialog dialog) {
        dismissActiveDialog();
        activeDialog = dialog;
        if (!isFinishing() && !isDestroyed()) {
            dialog.show();
        }
    }

    private void dismissDialog(AlertDialog dialog) {
        if (dialog != null && dialog.isShowing()) {
            try {
                dialog.dismiss();
            } catch (IllegalArgumentException ignored) {
                // Window already detached during teardown
            }
        }
        if (activeDialog == dialog) {
            activeDialog = null;
        }
    }

    private void dismissActiveDialog() {
        AlertDialog dialog = activeDialog;
        activeDialog = null;
        if (dialog != null && dialog.isShowing()) {
            try {
                dialog.dismiss();
            } catch (IllegalArgumentException ignored) {
                // Window already detached during teardown
            }
        }
    }

    LocalLibraryServer getLocalServerForTest() {
        return server;
    }

    @Override
    protected void onDestroy() {
        pendingOpenLibrary = false;
        pendingLibraryUpdate = -1;
        pendingSave = null;
        if (activeTransfer != null) {
            activeTransfer.cancel();
            activeTransfer = null;
        }
        dismissActiveDialog();
        if (webView != null) {
            webView.stopLoading();
            webView.onPause();
            webView.removeJavascriptInterface("RPGAndroid");
            webView.setWebChromeClient(null);
            webView.setDownloadListener(null);
            if (webView.getParent() instanceof ViewGroup) {
                ((ViewGroup) webView.getParent()).removeView(webView);
            }
            webView.loadUrl("about:blank");
            webView.removeAllViews();
            webView.destroy();
            webView = null;
        }
        if (server != null) {
            try {
                server.stop();
            } catch (Exception ignored) {
                // Best-effort shutdown on Activity destroy
            }
            server = null;
        }
        super.onDestroy();
    }

    private class AndroidBridge {
        @JavascriptInterface
        public int getLocalPort() {
            LocalLibraryServer local = server;
            return local == null ? 0 : local.getListeningPort();
        }

        @JavascriptInterface
        public String getMode() {
            return mode;
        }

        @JavascriptInterface
        public String getVersion() {
            return BuildConfig.VERSION_NAME;
        }

        @JavascriptInterface
        public void scanRemote() {
            runOnUiThread(() -> startScanner(
                    "remote",
                    "Наведите камеру на QR-код пульта в приложении на ПК"));
        }

        @JavascriptInterface
        public void scanTransfer() {
            runOnUiThread(() -> startScanner(
                    "transfer",
                    "Наведите камеру на QR-код переноса библиотеки на ПК"));
        }

        @JavascriptInterface
        public void connectRemote(String url) {
            runOnUiThread(() -> loadRemote(url));
        }

        @JavascriptInterface
        public void openLocal() {
            runOnUiThread(MainActivity.this::loadLocalLibrary);
        }

        @JavascriptInterface
        public void saveFile(String id, String name, String mimeType, String content) {
            byte[] data = content.getBytes(StandardCharsets.UTF_8);
            runOnUiThread(() -> startSaveDialog(id, name, mimeType, data));
        }
    }

    /** A file the page asked to save; held while the system dialog is open. */
    private static final class PendingSave {
        final String id;
        final String name;
        final byte[] content;

        PendingSave(String id, String name, byte[] content) {
            this.id = id;
            this.name = name;
            this.content = content;
        }
    }
}
