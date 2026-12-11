package cn.local.nodledger;

import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class ReceiptListener extends NotificationListenerService {
    @Override public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        SharedPreferences prefs = getSharedPreferences("inbox", MODE_PRIVATE);
        String pkg = sbn.getPackageName();
        boolean sms = pkg.equals(Telephony.Sms.getDefaultSmsPackage(this));
        boolean wechat = pkg.equals("com.tencent.mm");
        boolean alipay = pkg.equals("com.eg.android.AlipayGphone");
        if (!(sms || wechat || alipay) || !prefs.getBoolean(sms ? "sms" : pkg, false)) return;
        Notification n = sbn.getNotification();
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0 || n.extras == null) return;
        Bundle e = n.extras;
        String title = String.valueOf(e.getCharSequence(Notification.EXTRA_TITLE, ""));
        if (wechat && !(title.contains("微信支付") || title.contains("收款助手"))) return;
        String body = String.valueOf(e.getCharSequence(Notification.EXTRA_BIG_TEXT, ""));
        if (body.isEmpty()) body = String.valueOf(e.getCharSequence(Notification.EXTRA_TEXT, ""));
        String text = ReceiptText.summarize(body);
        if (text == null && !body.isEmpty()) text = ReceiptText.summarize(title + " " + body);
        if (text == null) return;
        long time = n.when > 0 && n.when <= sbn.getPostTime() ? n.when : sbn.getPostTime();
        String id = UUID.nameUUIDFromBytes((sbn.getKey() + "|" + time + "|" + text).getBytes(StandardCharsets.UTF_8)).toString();
        try {
            JSONArray items = new JSONArray(prefs.getString("items", "[]"));
            for (int i = 0; i < items.length(); i++) if (id.equals(items.getJSONObject(i).getString("id"))) return;
            while (items.length() >= 80) items.remove(0);
            items.put(new JSONObject().put("source", sms ? "短信" : "通知").put("text", text).put("id", id).put("time", time));
            prefs.edit().putString("items", items.toString()).apply();
        } catch (JSONException ignored) { /* Keep existing inbox intact. */ }
    }
}
