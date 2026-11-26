import json
import re


def _extract_csrf(html: str) -> str:
    match = re.search(r'name="csrf_token"\s+value="([^"]+)"', html)
    assert match, "Expected csrf_token hidden input in HTML"
    return match.group(1)


def test_pwa_manifest_service_worker_and_offline_route(client):
    manifest_res = client.get("/manifest.webmanifest")
    assert manifest_res.status_code == 200
    assert "manifest+json" in manifest_res.content_type
    manifest = json.loads(manifest_res.data.decode("utf-8"))
    assert "ZestMart" in manifest["name"]
    assert manifest["display"] == "standalone"
    assert manifest["start_url"] == "/"
    assert len(manifest["icons"]) >= 2

    sw_res = client.get("/sw.js")
    assert sw_res.status_code == 200
    assert "javascript" in sw_res.content_type
    sw_text = sw_res.data.decode("utf-8")
    assert "/offline" in sw_text

    offline_res = client.get("/offline")
    assert offline_res.status_code == 200
    assert b"ZestMart" in offline_res.data


def test_storefront_pwa_tags_bilingual_and_no_dollar_prices(client):
    res = client.get("/")
    assert res.status_code == 200
    html = res.data.decode("utf-8")
    assert "ZestMart" in html
    assert 'rel="manifest"' in html
    assert "/manifest.webmanifest" in html
    assert "serviceWorker" in html
    assert "₹" in html
    assert not re.search(r"\$\d", html), "Found unexpected $ price in storefront HTML"

    res_hi = client.get("/lang/hi", follow_redirects=True)
    assert res_hi.status_code == 200
    html_hi = res_hi.data.decode("utf-8")
    assert "ज़ेस्टमार्ट" in html_hi
    assert "कार्ट" in html_hi

    res_en = client.get("/lang/en", follow_redirects=True)
    assert res_en.status_code == 200
    assert "ZestMart" in res_en.data.decode("utf-8")


def test_checkout_leaflet_fulfillment_and_track_stepper(client):
    home = client.get("/")
    csrf = _extract_csrf(home.data.decode("utf-8"))
    add_res = client.post(
        "/cart/add/1",
        data={"csrf_token": csrf, "quantity": "1"},
        follow_redirects=True,
    )
    assert add_res.status_code == 200

    checkout_res = client.get("/checkout")
    assert checkout_res.status_code == 200
    checkout_html = checkout_res.data.decode("utf-8")
    assert 'name="fulfillment_type"' in checkout_html
    assert "leaflet" in checkout_html.lower()
    assert 'name="delivery_lat"' in checkout_html
    assert 'name="delivery_lng"' in checkout_html
    assert not re.search(r"\$\d", checkout_html), "Found unexpected $ price in checkout HTML"

    checkout_csrf = _extract_csrf(checkout_html)
    place_res = client.post(
        "/checkout",
        data={
            "csrf_token": checkout_csrf,
            "customer_name": "Asha Devi",
            "customer_phone": "9876543210",
            "fulfillment_type": "delivery",
            "delivery_address_text": "14 Civil Lines, Bareilly",
            "delivery_landmark": "Near Patel Chowk",
            "delivery_lat": "28.3675",
            "delivery_lng": "79.4310",
            "payment_method": "COD",
        },
        follow_redirects=True,
    )
    assert place_res.status_code == 200
    track_html = place_res.data.decode("utf-8")
    assert "Placed" in track_html
    assert "Accepted" in track_html
    assert "Preparing" in track_html
    assert "Delivered" in track_html
    assert "28.3675" not in track_html
    assert "79.4310" not in track_html


def test_admin_portal_ui_renders(client):
    login_page = client.get("/admin/login")
    assert login_page.status_code == 200
    csrf = _extract_csrf(login_page.data.decode("utf-8"))
    res = client.post(
        "/admin/login",
        data={"csrf_token": csrf, "username": "admin", "password": "admin123"},
        follow_redirects=True,
    )
    assert res.status_code == 200
    html = res.data.decode("utf-8")
    assert "Store Operations" in html
    assert "zm-admin-shell" in html
