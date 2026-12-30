// Standalone RTL oracle for the browser simulator. Bit 12 marks reset.
`timescale 1ns/1ps
`default_nettype none
module replay_tb;
  reg clk = 0;
  reg [12:0] vector;
  wire [7:0] out, debug, oe;
  integer rc;
  tt_um_tazeem_tiny_sentinel dut(
    .clk(clk), .rst_n(!vector[12]), .ena(1'b1), .ui_in(vector[7:0]),
    .uio_in({4'b0,vector[11:8]}), .uo_out(out), .uio_out(debug), .uio_oe(oe)
  );
  initial begin
    rc = $fscanf('h80000000, "%h", vector);
    while (rc == 1) begin
      #5 clk = 1;
      #4;
      if (!vector[12]) $display("%0d %0d %0d %0d", out, debug, oe, dut.baseline);
      #1 clk = 0;
      rc = $fscanf('h80000000, "%h", vector);
    end
    $finish;
  end
endmodule
