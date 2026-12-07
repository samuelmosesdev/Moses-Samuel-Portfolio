"use strict";

const OWNER = "samuelmosesdev";
const REPOSITORY = "Moses-Samuel-Portfolio";
const BRANCH = "main";
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const tokenInput = document.getElementById("accessToken");
const fileInput = document.getElementById("imageFile");
const slotSelect = document.getElementById("imageSlot");
const publishButton = document.getElementById("publishButton");
const previewWrap = document.getElementById("previewWrap");
const previewImage = document.getElementById("imagePreview");
const status = document.getElementById("status");
let selectedFile = null;
let previewUrl = null;

function showStatus(message, kind = "") {
  status.textContent = message;
  status.className = `status ${kind}`.trim();
}

fileInput.addEventListener("change", () => {
  selectedFile = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
  publishButton.disabled = !selectedFile;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  if (selectedFile) {
    previewUrl = URL.createObjectURL(selectedFile);
    previewImage.src = previewUrl;
    previewWrap.hidden = false;
    showStatus("");
  } else {
    previewWrap.hidden = true;
  }
});

function resizeAsJpeg(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not convert that image.")), "image/jpeg", 0.88);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("That file could not be opened as an image."));
    };
    image.src = objectUrl;
  });
}

async function toBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function githubRequest(path, token, options = {}) {
  const response = await fetch(`https://api.github.com/repos/${OWNER}/${REPOSITORY}/contents/${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers
    }
  });
  let data = {};
  try { data = await response.json(); } catch (_) { /* GitHub may return no JSON. */ }
  if (!response.ok && response.status !== 404) {
    throw new Error(data.message || `GitHub returned an error (${response.status}).`);
  }
  return { response, data };
}

publishButton.addEventListener("click", async () => {
  const token = tokenInput.value.trim();
  if (!token) return showStatus("Paste your GitHub access token first.", "error");
  if (!selectedFile) return showStatus("Choose an image first.", "error");
  if (!selectedFile.type.startsWith("image/")) return showStatus("Please choose an image file.", "error");
  if (selectedFile.size > MAX_FILE_BYTES) return showStatus("That image is larger than 20 MB. Please choose a smaller file.", "error");

  publishButton.disabled = true;
  showStatus("Preparing image and publishing to GitHub…");
  try {
    const path = slotSelect.value;
    const { response, data: existing } = await githubRequest(encodeURI(path), token);
    const jpeg = await resizeAsJpeg(selectedFile);
    const payload = {
      message: `Update portfolio image: ${path.split("/").pop()}`,
      content: await toBase64(jpeg),
      branch: BRANCH
    };
    if (response.ok && existing.sha) payload.sha = existing.sha;
    const { data } = await githubRequest(encodeURI(path), token, {
      method: "PUT",
      body: JSON.stringify(payload)
    });
    if (!data.content) throw new Error("GitHub did not confirm the image update.");
    showStatus("Published! Your portfolio image should update in a minute or two after the site deploys.", "success");
    fileInput.value = "";
    selectedFile = null;
    publishButton.disabled = true;
  } catch (error) {
    const message = error.message || "Something went wrong while publishing.";
    if (message.includes("Not Found") || message.includes("Bad credentials")) {
      showStatus("GitHub rejected the request. Check that the token is valid, has Contents read/write access, and is limited to this repository.", "error");
    } else if (message.includes("already exists") || message.includes("sha")) {
      showStatus("The image changed at the same time. Please try publishing again.", "error");
    } else {
      showStatus(message, "error");
    }
  } finally {
    publishButton.disabled = !selectedFile;
  }
});
