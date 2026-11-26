from flask import has_request_context, request, session

SUPPORTED_LANGS = ("en", "hi")

TRANSLATIONS: dict[str, dict[str, str]] = {
    "en": {
        "app_name": "ZestMart",
        "tagline": "Bareilly's Neighbourhood Kirana — Fast Delivery & Express Pickup",
        "search_placeholder": "Search atta, milk, dal, chini, oil...",
        "search_btn": "Search",
        "all_categories": "All",
        "offers": "Offers",
        "buy_again": "Buy Again",
        "in_stock_only": "In Stock Only",
        "add_to_cart": "Add",
        "out_of_stock": "Out of Stock",
        "low_stock": "Low Stock",
        "cart": "Cart",
        "my_orders": "My Orders",
        "login": "Login",
        "register": "Register",
        "logout": "Logout",
        "admin_portal": "Admin",
        "home_delivery": "Home Delivery",
        "store_pickup": "Store Pickup (Free)",
        "free_delivery": "Free Delivery",
        "delivery_fee": "Delivery Fee",
        "subtotal": "Subtotal",
        "total": "Total",
        "checkout": "Proceed to Checkout",
        "place_order": "Place Order",
        "cod": "Cash on Delivery (COD)",
        "upi": "Direct Store UPI (QR / App)",
        "razorpay": "Pay Online (Razorpay)",
        "customer_name": "Full Name",
        "mobile_number": "10-Digit Mobile Number",
        "street_address": "House No. / Street / Mohalla",
        "landmark": "Nearby Landmark",
        "delivery_instructions": "Delivery Instructions (Optional)",
        "pickup_slot": "Preferred Pickup Slot",
        "track_order": "Track Order",
        "reorder_all": "Reorder All",
        "save_details": "Save my details for next time",
        "send_otp": "Send OTP",
        "verify_otp": "Verify OTP",
        "empty_cart": "Your basket is empty.",
        "continue_shopping": "Browse Kirana Items",
    },
    "hi": {
        "app_name": "ज़ेस्टमार्ट",
        "tagline": "बरेली की अपनी किराना दुकान — तेज़ डिलीवरी और स्टोर पिकअप",
        "search_placeholder": "आटा, दूध, दाल, चीनी, तेल खोजें...",
        "search_btn": "खोजें",
        "all_categories": "सभी",
        "offers": "ऑफ़र",
        "buy_again": "फिर से खरीदें",
        "in_stock_only": "केवल स्टॉक में",
        "add_to_cart": "जोड़ें",
        "out_of_stock": "स्टॉक समाप्त",
        "low_stock": "कम स्टॉक",
        "cart": "कार्ट",
        "my_orders": "मेरे ऑर्डर",
        "login": "लॉगिन",
        "register": "रजिस्टर",
        "logout": "लॉगआउट",
        "admin_portal": "एडमिन",
        "home_delivery": "होम डिलीवरी",
        "store_pickup": "स्टोर पिकअप (मुफ़्त)",
        "free_delivery": "मुफ़्त डिलीवरी",
        "delivery_fee": "डिलीवरी शुल्क",
        "subtotal": "उप-योग",
        "total": "कुल राशि",
        "checkout": "चेकआउट करें",
        "place_order": "ऑर्डर कन्फर्म करें",
        "cod": "कैश ऑन डिलीवरी (COD)",
        "upi": "सीधा स्टोर UPI (QR / ऐप)",
        "razorpay": "ऑनलाइन भुगतान (Razorpay)",
        "customer_name": "पूरा नाम",
        "mobile_number": "10 अंकों का मोबाइल नंबर",
        "street_address": "मकान नं. / गली / मोहल्ला",
        "landmark": "नज़दीकी पहचान (लैंडमार्क)",
        "delivery_instructions": "डिलीवरी निर्देश (वैकल्पिक)",
        "pickup_slot": "पिकअप समय चुनें",
        "track_order": "ऑर्डर ट्रैक करें",
        "reorder_all": "फिर से ऑर्डर करें",
        "save_details": "अगली बार के लिए विवरण सहेजें",
        "send_otp": "OTP भेजें",
        "verify_otp": "OTP सत्यापित करें",
        "empty_cart": "आपकी टोकरी खाली है।",
        "continue_shopping": "सामान देखें",
    },
}


def get_lang() -> str:
    """Return the active UI language ('en' or 'hi') from session/cookie."""
    if not has_request_context():
        return "en"
    lang = session.get("lang") or request.cookies.get("zestmart_lang") or "en"
    return lang if lang in SUPPORTED_LANGS else "en"


def t(key: str, lang: str | None = None) -> str:
    """Translate a UI key into the requested or active language."""
    resolved = lang if lang in SUPPORTED_LANGS else get_lang()
    return TRANSLATIONS.get(resolved, {}).get(key) or TRANSLATIONS["en"].get(key, key)
