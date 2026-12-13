int toStripeMinorUnits(int amountAed) {
  if (amountAed < 0) {
    throw ArgumentError('Amount in AED cannot be negative: $amountAed');
  }
  return amountAed * 100;
}
