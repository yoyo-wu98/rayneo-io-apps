package cn.local.nodledger;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ReceiptText {
    private static final Pattern BLOCK = Pattern.compile("验证码|校验码|动态码|失败|未付款|收款码|待收款|请支付|支付密码|未扣款|未支付|待支付|待付款|待入账|待到账|未到账|优惠券|申请退款|退款中|将退款|USD|HKD|美元|美金|港币|港元|欧元|日元", Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT = Pattern.compile("消费|支出|扣款|付款|支付成功|转出|支付人民币|支付[¥￥0-9]");
    private static final Pattern CREDIT = Pattern.compile("收入|收款(?!方|人|商户|账户|银行|卡)|入账|转入|收到.*元|工资到账");
    private static final String NUMBER = "((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]{1,2})?)";
    private static final Pattern AMOUNT = Pattern.compile("¥\\s*" + NUMBER +
            "(?![0-9]|[.,][0-9])|(?<![0-9.])(?<![0-9],)" + NUMBER + "\\s*元");
    private static final Pattern MERCHANT = Pattern.compile("(?:商户|商家|对方)\\s*[:：]\\s*([^\\s，。；,;]{1,24})|(?:在|向)([^，。；\\s]{1,20}?)(?:消费|付款|支付)");
    private static final Pattern ORDER = Pattern.compile("(?:交易单号|交易号|订单号)\\s*[:：#]?\\s*([A-Za-z0-9_-]{6,48})");
    // Persist only the normalized receipt. OTPs, balances and the original message are excluded.
    static String summarize(String text) {
        if (text == null || text.isEmpty() || text.length() > 1500) return null;
        text = Normalizer.normalize(text, Normalizer.Form.NFKC);
        if (BLOCK.matcher(text).find()) return null;
        String flow = text.contains("退款") || text.contains("退回") ? "退款"
                : CREDIT.matcher(text).find() ? "收入" : DEBIT.matcher(text).find() ? "支出" : null;
        if (flow == null) return null;
        Matcher price = AMOUNT.matcher(text.split("余额|可用额度", 2)[0]);
        if (!price.find()) return null;
        String amount = price.group(1) == null ? price.group(2) : price.group(1);
        if (price.find()) return null;
        amount = amount.replace(",", "");
        BigDecimal value = new BigDecimal(amount);
        if (value.signum() <= 0 || value.compareTo(BigDecimal.valueOf(100000000L)) > 0) return null;
        Matcher merchant = MERCHANT.matcher(text);
        Matcher order = ORDER.matcher(text);
        String compact = flow + amount + "元";
        if (merchant.find()) compact += " 商户：" + (merchant.group(1) == null ? merchant.group(2) : merchant.group(1));
        if (order.find()) compact += " 订单号：" + order.group(1);
        return compact;
    }
}
