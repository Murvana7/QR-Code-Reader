const wrapper = document.querySelector(".wrapper");
const form = document.querySelector("form");
const fileInp = document.querySelector("input[type='file']");
const infoText = form.querySelector(".content p");
const previewImg = form.querySelector("img");
const textarea = document.querySelector("textarea");
const closeBtn = document.querySelector(".close");
const copyBtn = document.querySelector(".copy");

// Open file picker when form is clicked
form.addEventListener("click", () => fileInp.click());

// When file selected
fileInp.addEventListener("change", () => {
  const file = fileInp.files[0];
  if (!file) return;

  // Preview the image
  previewImg.src = URL.createObjectURL(file);

  const formData = new FormData();
  formData.append("file", file);

  fetchRequest(formData);
});

function fetchRequest(formData) {
  infoText.innerText = "Scanning QR Code...";

  fetch("https://api.qrserver.com/v1/read-qr-code/", {
    method: "POST",
    body: formData
  })
    .then(res => res.json())
    .then(result => {
      // API response shape: [{ symbol: [{ data: "...", error: null }] }]
      const data = result?.[0]?.symbol?.[0]?.data;
      const error = result?.[0]?.symbol?.[0]?.error;

      if (!data || error) {
        infoText.innerText = "Couldn't read QR Code. Try a clearer image.";
        wrapper.classList.remove("active");
        textarea.value = "";
        return;
      }

      textarea.value = data;
      infoText.innerText = "Upload QR Code To Read";
      wrapper.classList.add("active");
    })
    .catch(() => {
      infoText.innerText = "Network error. Try again.";
      wrapper.classList.remove("active");
      textarea.value = "";
    });
}

// Close button: reset everything
closeBtn.addEventListener("click", () => {
  wrapper.classList.remove("active");
  textarea.value = "";
  fileInp.value = "";
  previewImg.removeAttribute("src");
  infoText.innerText = "Upload QR Code To Read";
});

// Copy button
copyBtn.addEventListener("click", async () => {
  const text = textarea.value.trim();
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    copyBtn.innerText = "Copied!";
    setTimeout(() => (copyBtn.innerText = "Copy Text"), 1200);
  } catch {
    // fallback
    textarea.disabled = false;
    textarea.select();
    document.execCommand("copy");
    textarea.disabled = true;
  }
});
