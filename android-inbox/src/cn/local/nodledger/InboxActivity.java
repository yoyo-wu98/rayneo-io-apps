package cn.local.nodledger;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.*;
import android.os.*;
import android.provider.Settings;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONException;

public final class InboxActivity extends Activity {
    private SharedPreferences prefs;
    private TextView status;
    private final SharedPreferences.OnSharedPreferenceChangeListener changed = (p, key) -> refresh();
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("inbox", MODE_PRIVATE);
        LinearLayout view = new LinearLayout(this);
        view.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(20 * getResources().getDisplayMetrics().density);
        view.setPadding(pad, pad * 2, pad, pad);
        TextView title = new TextView(this);
        title.setText("交易候选收件箱");
        title.setTextSize(24);
        view.addView(title);
        TextView info = new TextView(this);
        info.setText("勾选来源后开启系统通知访问。仅在本机保留最近 80 条匹配的交易摘要。复制候选后，打开眼镜「点头记账」，选择「贴通知」，逐笔点头。");
        view.addView(info);
        String[][] sources = {{"sms", "默认短信应用的通知预览"}, {"com.tencent.mm", "微信支付通知"}, {"com.eg.android.AlipayGphone", "支付宝交易通知"}};
        for (String[] source : sources) {
            CheckBox box = new CheckBox(this);
            box.setText(source[1]); box.setChecked(prefs.getBoolean(source[0], false));
            box.setOnCheckedChangeListener((button, checked) -> prefs.edit().putBoolean(source[0], checked).apply());
            view.addView(box);
        }
        status = new TextView(this); view.addView(status);
        Button permission = new Button(this); permission.setText("管理系统通知访问");
        permission.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        view.addView(permission);
        Button copy = new Button(this); copy.setText("复制候选到剪贴板");
        copy.setOnClickListener(v -> {
            String data = prefs.getString("items", "[]");
            if (data.equals("[]")) { Toast.makeText(this, "目前没有候选", Toast.LENGTH_SHORT).show(); return; }
            ClipData clip = ClipData.newPlainText("交易候选", "NOD1\n" + data);
            PersistableBundle options = new PersistableBundle();
            options.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(options);
            getSystemService(ClipboardManager.class).setPrimaryClip(clip);
            Toast.makeText(this, "已复制，请在点头记账中导入", Toast.LENGTH_SHORT).show();
        });
        view.addView(copy);
        Button clear = new Button(this); clear.setText("清空手机候选");
        clear.setOnClickListener(v -> new android.app.AlertDialog.Builder(this).setMessage("清空此手机上的待导入摘要？")
            .setNegativeButton("保留", null).setPositiveButton("清空", (d, w) -> prefs.edit().remove("items").apply()).show());
        view.addView(clear);
        ScrollView scroll = new ScrollView(this); scroll.addView(view); setContentView(scroll);
    }
    private void refresh() {
        try {
            int count = new JSONArray(prefs.getString("items", "[]")).length();
            boolean enabled = getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(new ComponentName(this, ReceiptListener.class));
            status.setText("系统授权" + (enabled ? "已开启" : "未开启") + "　候选 " + count + " 条");
        } catch (JSONException ignored) { status.setText("候选读取失败"); }
    }
    @Override public void onResume() { super.onResume(); prefs.registerOnSharedPreferenceChangeListener(changed); refresh(); }
    @Override public void onPause() { prefs.unregisterOnSharedPreferenceChangeListener(changed); super.onPause(); }
}
