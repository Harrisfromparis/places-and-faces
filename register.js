/* Places & Faces — "Register interest" sheet.
   Opens the dialog from any [data-open-register] control and sends the enquiry to the
   site's Wix Form ("Register interest"). The client id is the public headless OAuth id:
   it only mints anonymous visitor tokens, so it is safe in page source. */
(function () {
  "use strict";

  var API = "https://www.wixapis.com";
  var FORM_ID = "3855968f-9a17-48c3-ad88-d4b7744ca730";
  var CLIENT_ID = "2c62c16b-526f-49cf-a6f1-bc79e6367a4a";
  var CONTACT_EMAIL = "placesandfacesireland@gmail.com";
  /* Field keys in the Wix form. */
  var T = {
    first: "first_name_00e0",
    last: "last_name_1f41",
    address: "address_869b",
    phone: "phone_cdb3",
    email: "email_0155",
    premises: "premises_969f",
    date: "start_date_f5b3",
    info: "more_info_1d85"
  };

  var sheet = document.getElementById("register");
  if (!sheet || typeof sheet.showModal !== "function") return; /* links fall back to #contact */

  var form = sheet.querySelector("form");
  var done = sheet.querySelector(".done");
  var status = sheet.querySelector(".form-status");
  var submitBtn = form.querySelector("[type=submit]");
  var opener = null;

  /* ---------- open / close ---------- */
  function open(from) {
    opener = from || null;
    if (!done.hidden) reset();
    var d = form.elements.date;
    if (d && !d.min) d.min = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    sheet.showModal();
    document.documentElement.classList.add("sheet-open");
    sheet.scrollTop = 0;
  }
  function reset() {
    form.reset();
    form.hidden = false;
    done.hidden = true;
    setStatus("");
    Array.prototype.forEach.call(form.querySelectorAll("[aria-invalid]"), function (el) { showError(el, ""); });
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-open-register]");
    if (t) { e.preventDefault(); open(t); return; }
    if (e.target.closest && e.target.closest("[data-close-register]")) { sheet.close(); return; }
    if (e.target === sheet) sheet.close(); /* click on the backdrop */
  });
  sheet.addEventListener("close", function () {
    document.documentElement.classList.remove("sheet-open");
    if (location.hash === "#register" && history.replaceState) history.replaceState(null, "", location.pathname + location.search);
    if (opener && opener.focus) opener.focus();
  });
  /* Links from other pages arrive as index.html#register. */
  function fromHash() { if (location.hash === "#register" && !sheet.open) open(null); }
  window.addEventListener("hashchange", fromHash);
  fromHash();

  /* ---------- validation ---------- */
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  /* Wix stores phone numbers as E.164. Irish numbers typed with a leading 0 become +353. */
  function toE164(raw) {
    var v = String(raw || "").replace(/[^0-9+]/g, "");
    if (v.indexOf("00") === 0) v = "+" + v.slice(2);
    else if (v.charAt(0) === "0") v = "+353" + v.slice(1);
    else if (v && v.charAt(0) !== "+") v = "+" + v;
    return v;
  }
  function check(el) {
    var v = el.value.trim();
    if (el.required && !v) return el.dataset.missing || "Please fill this in.";
    if (v && el.name === "email" && !EMAIL.test(v)) return "Please enter an email address, like name@example.ie.";
    if (v && el.name === "phone" && !/^\+[1-9]\d{6,14}$/.test(toE164(v))) return "Please enter a phone number, like 087 123 4567.";
    return "";
  }
  function showError(el, msg) {
    var box = document.getElementById(el.id + "-error");
    if (box) box.textContent = msg;
    if (msg) el.setAttribute("aria-invalid", "true"); else el.removeAttribute("aria-invalid");
  }
  form.addEventListener("focusout", function (e) {
    var el = e.target;
    if (el.name && el.type !== "checkbox" && (el.value.trim() || el.hasAttribute("aria-invalid"))) showError(el, check(el));
    if (status.classList.contains("bad") && !form.querySelector("[aria-invalid]")) setStatus("");
  });
  function setStatus(msg, bad) {
    status.textContent = msg;
    status.classList.toggle("bad", !!bad);
  }

  /* ---------- Wix ---------- */
  var token = null;
  function visitorToken() {
    if (token && token.expires > Date.now() + 60000) return Promise.resolve(token.value);
    return fetch(API + "/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId: CLIENT_ID, grantType: "anonymous" })
    }).then(function (r) {
      if (!r.ok) throw new Error("auth " + r.status);
      return r.json();
    }).then(function (d) {
      token = { value: d.access_token, expires: Date.now() + d.expires_in * 1000 };
      return token.value;
    });
  }
  function send(values) {
    return visitorToken().then(function (t) {
      return fetch(API + "/form-submission-service/v4/submissions", {
        method: "POST",
        headers: { Authorization: t, "Content-Type": "application/json" },
        body: JSON.stringify({ submission: { formId: FORM_ID, submissions: values } })
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok || !(j.submission && j.submission.id)) throw new Error("submit " + r.status);
        return j.submission;
      });
    });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (submitBtn.disabled) return;
    var f = form.elements, firstBad = null;
    ["name", "address", "phone", "email", "premises"].forEach(function (n) {
      var msg = check(f[n]);
      showError(f[n], msg);
      if (msg && !firstBad) firstBad = f[n];
    });
    if (firstBad) {
      setStatus("Please check the highlighted details.", true);
      firstBad.focus();
      return;
    }
    var name = f.name.value.trim().replace(/\s+/g, " ");
    var cut = name.indexOf(" ");
    var values = {};
    values[T.first] = cut < 0 ? name : name.slice(0, cut);
    if (cut > 0) values[T.last] = name.slice(cut + 1);
    if (f.address.value.trim()) values[T.address] = f.address.value.trim();
    values[T.phone] = toE164(f.phone.value);
    values[T.email] = f.email.value.trim();
    values[T.premises] = f.premises.value.trim();
    if (f.date.value) values[T.date] = f.date.value; /* yyyy-mm-dd */
    values[T.info] = !!f.info.checked;

    submitBtn.disabled = true;
    setStatus("Sending…");
    send(values).then(function () {
      form.hidden = true;
      done.hidden = false;
      setStatus("");
      var h = done.querySelector("h3");
      h.setAttribute("tabindex", "-1");
      h.focus();
      sheet.scrollTop = 0;
    }).catch(function () {
      setStatus("Sorry, that did not send. Please try again, or email " + CONTACT_EMAIL + ".", true);
    }).then(function () {
      submitBtn.disabled = false;
    });
  });
})();
