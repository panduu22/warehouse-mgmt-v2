package com.adithyatech.app;

import android.content.Context;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.addJavascriptInterface(new AndroidPrintBridge(), "AndroidPrint");
        }
    }

    private class AndroidPrintBridge {
        @JavascriptInterface
        public void print(final String jobName) {
            runOnUiThread(() -> {
                WebView webView = getBridge().getWebView();
                if (webView == null) return;
                PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (printManager == null) return;
                String safeName = (jobName != null && !jobName.trim().isEmpty())
                        ? jobName.trim()
                        : getString(R.string.app_name) + " Document";
                PrintDocumentAdapter printAdapter = webView.createPrintDocumentAdapter(safeName);
                printManager.print(safeName, printAdapter, new PrintAttributes.Builder().build());
            });
        }
    }
}
