package com.mwt3.swf2es;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebChromeClient.FileChooserParams;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {

    private static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    private static final String START_URL = APP_ORIGIN + "/assets/web/index.html";
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_STORAGE_PERMISSION = 1002;
    private static final long DOUBLE_BACK_INTERVAL_MS = 2000L;

    private WebView webView;
    private WebViewAssetLoader assetLoader;
    private ValueCallback<Uri[]> filePathCallback;
    private FrameLayout rootLayout;
    private FrameLayout customViewContainer;
    private WebChromeClient webChromeClient;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private long lastBackPressedAt = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersiveFullscreen();
        unlockHighestRefreshRate();

        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain("appassets.androidplatform.net")
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.BLACK);
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        customViewContainer = new FrameLayout(this);
        customViewContainer.setBackgroundColor(Color.BLACK);
        customViewContainer.setVisibility(View.GONE);
        rootLayout.addView(customViewContainer, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        configureWebView(webView);
        setContentView(rootLayout);

        // 禁止系统深色模式 / 强制暗黑反色影响 WebView 与页面（否则 2D canvas 白字会被反成深灰）。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().getDecorView().setForceDarkAllowed(false);
            webView.setForceDarkAllowed(false);
        }

        // Android 7-9 导出到公共下载目录需要旧版存储权限；Android 10+ 使用 MediaStore 无需权限。
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(
                    new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE},
                    REQ_STORAGE_PERMISSION);
        }

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (customView != null) {
                    if (webChromeClient != null) {
                        webChromeClient.onHideCustomView();
                    }
                    lastBackPressedAt = 0L;
                    return;
                }
                long now = System.currentTimeMillis();
                if (now - lastBackPressedAt <= DOUBLE_BACK_INTERVAL_MS) {
                    lastBackPressedAt = 0L;
                    finish();
                } else {
                    lastBackPressedAt = now;
                    showToast("再按一次返回键退出游戏", Toast.LENGTH_SHORT);
                }
            }
        });

        webView.loadUrl(START_URL);
    }

    @SuppressWarnings("deprecation")
    private void configureWebView(WebView view) {
        WebSettings settings = view.getSettings();
        // Android 13+ 使用 algorithmic darkening 开关，Android 10~12 使用旧 Force Dark 开关，统一关闭。
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            settings.setAlgorithmicDarkeningAllowed(false);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            settings.setForceDark(WebSettings.FORCE_DARK_OFF);
        }
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView webView, WebResourceRequest request) {
                return interceptRequest(request);
            }
        });

        webChromeClient = new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                return openFileChooser(callback);
            }

            @Override
            public void onShowCustomView(View customView, CustomViewCallback callback) {
                if (customView == null) {
                    if (callback != null) {
                        callback.onCustomViewHidden();
                    }
                    return;
                }
                if (MainActivity.this.customView != null) {
                    onHideCustomView();
                }
                MainActivity.this.customView = customView;
                customViewCallback = callback;
                if (customView.getParent() instanceof ViewGroup) {
                    ((ViewGroup) customView.getParent()).removeView(customView);
                }
                if (customViewContainer != null) {
                    customViewContainer.removeAllViews();
                    customViewContainer.addView(customView, new FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            Gravity.CENTER));
                    customViewContainer.setVisibility(View.VISIBLE);
                }
                if (webView != null) {
                    webView.setVisibility(View.GONE);
                }
                applyImmersiveFullscreen();
            }

            @Override
            public void onHideCustomView() {
                View currentView = MainActivity.this.customView;
                CustomViewCallback callback = customViewCallback;
                MainActivity.this.customView = null;
                customViewCallback = null;
                if (currentView != null) {
                    if (currentView.getParent() instanceof ViewGroup) {
                        ((ViewGroup) currentView.getParent()).removeView(currentView);
                    }
                    if (customViewContainer != null) {
                        customViewContainer.removeView(currentView);
                    }
                }
                if (customViewContainer != null) {
                    customViewContainer.removeAllViews();
                    customViewContainer.setVisibility(View.GONE);
                }
                if (webView != null) {
                    webView.setVisibility(View.VISIBLE);
                }
                if (callback != null) {
                    callback.onCustomViewHidden();
                }
                applyImmersiveFullscreen();
            }
        };
        view.setWebChromeClient(webChromeClient);

        view.addJavascriptInterface(new MwtAndroidBridge(), "MwtAndroid");
    }

    private WebResourceResponse interceptRequest(WebResourceRequest request) {
        Uri uri = request.getUrl();
        WebResourceResponse response = assetLoader.shouldInterceptRequest(uri);
        if (response == null || response.getData() == null) {
            return response;
        }

        String mimeType = resolveMimeType(uri.getPath());
        if (mimeType == null) {
            return response;
        }

        String encoding = isTextMimeType(mimeType) ? "utf-8" : null;
        String reasonPhrase = response.getReasonPhrase() != null
                ? response.getReasonPhrase()
                : "OK";
        try {
            return new WebResourceResponse(
                    mimeType,
                    encoding,
                    response.getStatusCode(),
                    reasonPhrase,
                    response.getResponseHeaders(),
                    response.getData());
        } catch (Exception ignored) {
            return response;
        }
    }

    private static String resolveMimeType(String path) {
        if (path == null) {
            return null;
        }
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".wasm")) {
            return "application/wasm";
        }
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) {
            return "text/javascript";
        }
        if (lower.endsWith(".swf")) {
            return "application/x-shockwave-flash";
        }
        if (lower.endsWith(".otf")) {
            return "font/otf";
        }
        if (lower.endsWith(".ttf")) {
            return "font/ttf";
        }
        if (lower.endsWith(".woff")) {
            return "font/woff";
        }
        if (lower.endsWith(".woff2")) {
            return "font/woff2";
        }
        if (lower.endsWith(".mp3")) {
            return "audio/mpeg";
        }
        if (lower.endsWith(".txt")) {
            return "text/plain";
        }
        if (lower.endsWith(".json")) {
            return "application/json";
        }
        if (lower.endsWith(".html") || lower.endsWith(".htm")) {
            return "text/html";
        }
        if (lower.endsWith(".css")) {
            return "text/css";
        }
        if (lower.endsWith(".svg")) {
            return "image/svg+xml";
        }
        if (lower.endsWith(".png")) {
            return "image/png";
        }
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return "image/jpeg";
        }
        if (lower.endsWith(".webp")) {
            return "image/webp";
        }
        if (lower.endsWith(".gif")) {
            return "image/gif";
        }
        if (lower.endsWith(".ico")) {
            return "image/x-icon";
        }
        if (lower.endsWith(".xml")) {
            return "application/xml";
        }
        if (lower.endsWith(".bin")) {
            return "application/octet-stream";
        }
        return null;
    }

    private static boolean isTextMimeType(String mimeType) {
        return mimeType.startsWith("text/")
                || "application/json".equals(mimeType)
                || "application/xml".equals(mimeType)
                || "image/svg+xml".equals(mimeType);
    }

    private boolean openFileChooser(ValueCallback<Uri[]> callback) {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        filePathCallback = callback;

        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(intent, REQ_FILE_CHOOSER);
            return true;
        } catch (Exception e) {
            filePathCallback = null;
            if (callback != null) {
                callback.onReceiveValue(null);
            }
            showToast("无法打开文件选择器", Toast.LENGTH_SHORT);
            return false;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback == null) {
                return;
            }
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    List<Uri> uris = new ArrayList<>();
                    for (int i = 0; i < count; i++) {
                        Uri uri = data.getClipData().getItemAt(i).getUri();
                        if (uri != null) {
                            uris.add(uri);
                        }
                    }
                    if (!uris.isEmpty()) {
                        results = uris.toArray(new Uri[0]);
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveFullscreen() {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }

        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @SuppressWarnings("deprecation")
    private void unlockHighestRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }
        try {
            Display display = getWindowManager().getDefaultDisplay();
            Display.Mode current = display.getMode();
            if (current == null) {
                return;
            }
            int width = current.getPhysicalWidth();
            int height = current.getPhysicalHeight();
            Display.Mode best = current;
            float bestRate = current.getRefreshRate();
            for (Display.Mode mode : display.getSupportedModes()) {
                if (mode.getPhysicalWidth() != width || mode.getPhysicalHeight() != height) {
                    continue;
                }
                if (mode.getRefreshRate() > bestRate + 0.01f) {
                    best = mode;
                    bestRate = mode.getRefreshRate();
                }
            }
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.preferredDisplayModeId = best.getModeId();
            getWindow().setAttributes(lp);
        } catch (Exception ignored) {
            // 个别设备不支持切换显示模式，保持系统默认刷新率即可。
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        applyImmersiveFullscreen();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (webView != null) {
            webView.removeJavascriptInterface("MwtAndroid");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void showToast(final String message, final int duration) {
        runOnUiThread(() -> Toast.makeText(MainActivity.this, message, duration).show());
    }

    private static String sanitizeFileName(String fileName) {
        String name = fileName == null ? "" : fileName.trim();
        name = name.replace('\\', '/');
        int slash = name.lastIndexOf('/');
        if (slash >= 0) {
            name = name.substring(slash + 1);
        }
        name = name.replaceAll("[\\r\\n\\t\\u0000]", "_");
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
            name = "mwt3-export.bin";
        }
        return name;
    }

    private static String guessExportMimeType(String fileName) {
        String lower = fileName.toLowerCase(Locale.US);
        if (lower.endsWith(".json")) {
            return "application/json";
        }
        if (lower.endsWith(".txt")) {
            return "text/plain";
        }
        return "application/octet-stream";
    }

    public class MwtAndroidBridge {

        @JavascriptInterface
        public boolean saveExportBase64(String fileName, String base64Data) {
            String safeName = sanitizeFileName(fileName);
            if (base64Data == null) {
                showToast("导出失败：数据为空", Toast.LENGTH_LONG);
                return false;
            }

            byte[] bytes;
            try {
                bytes = Base64.decode(base64Data, Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                showToast("导出失败：Base64 数据无效", Toast.LENGTH_LONG);
                return false;
            }

            boolean ok;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ok = saveToMediaStoreDownloads(safeName, bytes);
            } else {
                ok = saveToLegacyDownloads(safeName, bytes);
            }

            if (ok) {
                showToast("已保存到手机下载目录：" + safeName, Toast.LENGTH_LONG);
            }
            return ok;
        }

        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }

        @JavascriptInterface
        public void reapplyFullscreen() {
            runOnUiThread(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    applyImmersiveFullscreen();
                }
            });
        }
    }

    private boolean saveToMediaStoreDownloads(String fileName, byte[] bytes) {
        Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        ContentValues values = new ContentValues();
        values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
        values.put(MediaStore.Downloads.MIME_TYPE, guessExportMimeType(fileName));
        values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/");
        values.put(MediaStore.Downloads.IS_PENDING, 1);

        Uri itemUri = null;
        try {
            itemUri = getContentResolver().insert(collection, values);
            if (itemUri == null) {
                showToast("导出失败：无法创建下载文件", Toast.LENGTH_LONG);
                return false;
            }
            try (OutputStream out = getContentResolver().openOutputStream(itemUri)) {
                if (out == null) {
                    throw new IOException("openOutputStream 返回空");
                }
                out.write(bytes);
                out.flush();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            getContentResolver().update(itemUri, done, null, null);
            return true;
        } catch (Exception e) {
            if (itemUri != null) {
                try {
                    getContentResolver().delete(itemUri, null, null);
                } catch (Exception ignored) {
                    // 清理失败不影响错误提示。
                }
            }
            showToast("导出失败：" + e.getMessage(), Toast.LENGTH_LONG);
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private boolean saveToLegacyDownloads(String fileName, byte[] bytes) {
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            showToast("导出失败：未授予存储权限", Toast.LENGTH_LONG);
            return false;
        }
        File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        if (!dir.exists() && !dir.mkdirs()) {
            showToast("导出失败：无法创建下载目录", Toast.LENGTH_LONG);
            return false;
        }
        File outFile = new File(dir, fileName);
        try (FileOutputStream out = new FileOutputStream(outFile)) {
            out.write(bytes);
            out.flush();
            return true;
        } catch (Exception e) {
            showToast("导出失败：" + e.getMessage(), Toast.LENGTH_LONG);
            return false;
        }
    }
}
