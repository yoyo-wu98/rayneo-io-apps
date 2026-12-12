package cn.local.nodledger;
public class ReceiptCheck {
  public static void main(String[] args) {
    String[][] checks = {
      {"尾号1234在食堂消费18.80元，余额999元", "支出18.80元 商户：食堂"},
      {"支付成功 ￥18.80 商户：食堂 订单号：ABC001234", "支出18.80元 商户：食堂 订单号：ABC001234"},
      {"收款2.01元", "收入2.01元"}, {"退款到账0.02元", "退款0.02元"},
      {"验证码123456，消费18元", null}, {"未付款22元", null}, {"您的余额是123元", null},
      {"支付成功 ￥１，２３４．５６", "支出1234.56元"}, {"消费７．５元", "支出7.5元"},
      {"退款未到账2元", null}, {"将退款5元", null}, {"支出0.00元", null},
      {"消费¥12.345", null}, {"支付成功 12.345元", null}, {"支出1,23元", null},
      {"收入100000000.01元", null}, {"消费18元和20元", null}, {"支付成功1美金", null},
      {"支付成功，18元", "支出18元"}, {"收入待到账12.00元", null}
    };
    for (String[] c : checks) if (!java.util.Objects.equals(ReceiptText.summarize(c[0]),c[1])) throw new AssertionError(c[0]);
    System.out.println("Android receipt extraction: " + checks.length + " fixtures passed");
  }
}
