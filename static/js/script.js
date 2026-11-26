(function () {
    "use strict";

    // Register ZestMart PWA service worker
    if ("serviceWorker" in navigator) {
        window.addEventListener("load", function () {
            navigator.serviceWorker.register("/sw.js").catch(function () {
                // Silent fallback if service worker registration is blocked
            });
        });
    }

    // Checkout fulfillment toggle & Leaflet map pin
    var fulfillmentRadios = document.querySelectorAll('input[name="fulfillment_type"]');
    var deliveryFields = document.getElementById("zm-delivery-fields");
    var pickupFields = document.getElementById("zm-pickup-fields");
    var feeDisplay = document.getElementById("zm-summary-fee");
    var totalDisplay = document.getElementById("zm-summary-total");

    function updateFulfillmentUI() {
        var selected = document.querySelector('input[name="fulfillment_type"]:checked');
        var isPickup = selected && selected.value === "pickup";

        if (deliveryFields) {
            deliveryFields.style.display = isPickup ? "none" : "block";
        }
        if (pickupFields) {
            pickupFields.style.display = isPickup ? "block" : "none";
        }
        if (feeDisplay && totalDisplay) {
            var subtotal = parseInt(totalDisplay.getAttribute("data-subtotal") || "0", 10);
            var deliveryFee = parseInt(feeDisplay.getAttribute("data-delivery-fee") || "0", 10);
            var effectiveFee = isPickup ? 0 : deliveryFee;
            feeDisplay.textContent = "₹" + effectiveFee;
            totalDisplay.textContent = "₹" + (subtotal + effectiveFee);
        }
    }

    if (fulfillmentRadios.length > 0) {
        fulfillmentRadios.forEach(function (radio) {
            radio.addEventListener("change", updateFulfillmentUI);
        });
        updateFulfillmentUI();
    }

    // Leaflet pin map on /checkout
    var mapEl = document.getElementById("zm-map");
    if (mapEl) {
        var latInput = document.querySelector('input[name="delivery_lat"]');
        var lngInput = document.querySelector('input[name="delivery_lng"]');
        var fallbackNote = document.getElementById("zm-map-fallback");
        var locateBtn = document.getElementById("zm-locate-btn");

        var defaultLat = parseFloat(mapEl.getAttribute("data-store-lat") || "28.3670");
        var defaultLng = parseFloat(mapEl.getAttribute("data-store-lng") || "79.4304");
        var initialLat = latInput && latInput.value ? parseFloat(latInput.value) : defaultLat;
        var initialLng = lngInput && lngInput.value ? parseFloat(lngInput.value) : defaultLng;

        if (typeof window.L !== "undefined") {
            var map = window.L.map(mapEl).setView([initialLat, initialLng], 14);
            window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
                attribution: "&copy; OpenStreetMap contributors",
                maxZoom: 19
            }).addTo(map);

            var marker = window.L.marker([initialLat, initialLng], { draggable: true }).addTo(map);

            function setCoords(lat, lng) {
                if (latInput) {
                    latInput.value = lat.toFixed(6);
                }
                if (lngInput) {
                    lngInput.value = lng.toFixed(6);
                }
            }

            marker.on("dragend", function () {
                var pos = marker.getLatLng();
                setCoords(pos.lat, pos.lng);
            });

            map.on("click", function (ev) {
                marker.setLatLng(ev.latlng);
                setCoords(ev.latlng.lat, ev.latlng.lng);
            });

            if (locateBtn && "geolocation" in navigator) {
                locateBtn.addEventListener("click", function () {
                    navigator.geolocation.getCurrentPosition(
                        function (pos) {
                            var lat = pos.coords.latitude;
                            var lng = pos.coords.longitude;
                            map.setView([lat, lng], 16);
                            marker.setLatLng([lat, lng]);
                            setCoords(lat, lng);
                        },
                        function () {
                            if (fallbackNote) {
                                fallbackNote.style.display = "block";
                            }
                        }
                    );
                });
            }
        } else if (fallbackNote) {
            fallbackNote.style.display = "block";
            mapEl.style.display = "none";
        }
    }
})();
