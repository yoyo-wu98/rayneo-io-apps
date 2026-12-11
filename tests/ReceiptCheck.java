package cn.local.nodledger;
public class ReceiptCheck {
  public static void main(String[] args) {
    String[][] checks = {
      {"尾号1234在食堂消费18.80元，余额999元", "支出18.80元 商户：食堂"},
      {"支付成功 ￥18.80 商户：食堂 订单号：ABC001234", "支出18.80元 商户：食堂 订单号：ABC001234"},
      {"收款2.01元", "收入2.01元"}, {"退款到账0.02元", "退款0.02元"},
      {"验证码123456，消费18元", null}, {"未付款22元", null}, {"您的余额是123元", null}
    };
    for (String[] c : checks) if (!java.util.Objects.equals(ReceiptText.summarize(c[0]),c[1])) throw new AssertionError(c[0]);
    System.out.println("Android receipt extraction: 7 fixtures passed");
  }
}
