document.getElementById('roastBtn').addEventListener('click', async () => {
  const codeInput = document.getElementById('codeInput').value;
  const imageInput = document.getElementById('imageInput').files[0];
  const roastBtn = document.getElementById('roastBtn');
  const roastText = document.getElementById('roastText');
  const cleanCode = document.getElementById('cleanCode');
  const badgeContainer = document.getElementById('badgeContainer');
  const roastAudio = document.getElementById('roastAudio');

  if (!codeInput.trim() && !imageInput) {
    alert("Please paste code or upload an image!");
    return;
  }

  roastBtn.disabled = true;
  roastBtn.innerText = "Analyzing & Roasting...";
  roastText.innerText = "Processing through Azure AI...";

  let imageBase64 = null;
  if (imageInput) {
    imageBase64 = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(imageInput);
    });
  }

  try {
    const res = await fetch('/api/roast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        codeSnippet: codeInput,
        imageBase64: imageBase64 
      })
    });

    const data = await res.json();

    if (res.ok && data.roast) {
      if (data.extractedCode) {
        document.getElementById('codeInput').value = data.extractedCode;
      }
      roastText.innerText = data.roast;
      cleanCode.innerText = data.refactoredCode || "// No refactored code available.";
      badgeContainer.innerText = data.badge || "Code Reviewed";

      if (data.audioData) {
        roastAudio.src = `data:audio/mp3;base64,${data.audioData}`;
        roastAudio.style.display = "block";
        roastAudio.play();
      }
    } else {
      roastText.innerText = data.error || "Error getting roast. Try again.";
    }
  } catch (err) {
    console.error(err);
    roastText.innerText = "Something went wrong sending request.";
  } finally {
    roastBtn.disabled = false;
    roastBtn.innerText = "🔥 Roast & Rehab Me!";
  }
});