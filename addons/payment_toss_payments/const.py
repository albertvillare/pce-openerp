SUPPORTED_CURRENCIES = [
    'KRW',
]

# The codes of the payment methods to activate when Toss Payments is activated.
DEFAULT_PAYMENT_METHOD_CODES = {
    # Primary payment methods.
    'card',
    'bank_transfer',
    'mobile_phone',
}

# Mapping of payment method codes to Toss Payments codes.
PAYMENT_METHODS_MAPPING = {
    "card": "CARD",
    "bank_transfer": "TRANSFER",
    "mobile_phone": "MOBILE_PHONE",
}

# Mapping of transaction states to Toss Payments' payment statuses.
PAYMENT_STATUS_MAPPING = {
    'done': ('DONE'),
    'canceled': ('EXPIRED'),
    'error': ('ABORTED'),
    # CANCELED is a state sent by provider when transaction is refunded.
    'refunded': ('CANCELED', 'PARTIAL_CANCELED'),
}
