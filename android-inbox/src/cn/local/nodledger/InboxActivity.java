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
        info.setText("先勾选通知来源，再允许应用读取通知。手机最多保存最近 80 条交易记录。复制后，在眼镜上打开「点头记账」，选「贴通知」，逐笔点头确认。");
        view.addView(info);
        String[][] sources = {{"sms", "默认短信应用的通知预览"}, {"com.tencent.mm", "微信支付通知"}, {"com.eg.android.AlipayGphone", "支付宝交易通知"}};
        for (String[] source : sources) {
            CheckBox box = new CheckBox(this);
            box.setText(source[1]); box.setChecked(prefs.getBoolean(source[0], false));
            box.setOnCheckedChangeListener((button, checked) -> prefs.edit().putBoolean(source[0], checked).apply());
            view.addView(box);
        }
        status = new TextView(this); view.addView(status);
        Button permission = new Button(this); permission.setText("设置通知访问权限");
        permission.setOnClickListener(v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)));
        view.addView(permission);
        Button copy = new Button(this); copy.setText("复制待导入的交易");
        copy.setOnClickListener(v -> {
            String data = prefs.getString("items", "[]");
            if (data.equals("[]")) { Toast.makeText(this, "还没有可复制的交易", Toast.LENGTH_SHORT).show(); return; }
            ClipData clip = ClipData.newPlainText("交易候选", "NOD1\n" + data);
            PersistableBundle options = new PersistableBundle();
            options.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(options);
            getSystemService(ClipboardManager.class).setPrimaryClip(clip);
            Toast.makeText(this, "已复制，请在点头记账中导入", Toast.LENGTH_SHORT).show();
        });
        view.addView(copy);
        Button clear = new Button(this); clear.setText("清空待导入的交易");
        clear.setOnClickListener(v -> new android.app.AlertDialog.Builder(this).setMessage("清空这部手机上所有待导入的交易？")
            .setNegativeButton("保留", null).setPositiveButton("清空", (d, w) -> prefs.edit().remove("items").apply()).show());
        view.addView(clear);
        ScrollView scroll = new ScrollView(this); scroll.addView(view); setContentView(scroll);
    }
    private void refresh() {
        try {
            int count = new JSONArray(prefs.getString("items", "[]")).length();
            boolean enabled = getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(new ComponentName(this, ReceiptListener.class));
            status.setText("通知访问" + (enabled ? "已开启" : "未开启") + "　待导入 " + count + " 条");
        } catch (JSONException ignored) { status.setText("无法读取待导入的交易"); }
    }
    @Override public void onResume() { super.onResume(); prefs.registerOnSharedPreferenceChangeListener(changed); refresh(); }
    @Override public void onPause() { prefs.unregisterOnSharedPreferenceChangeListener(changed); super.onPause(); }
}
