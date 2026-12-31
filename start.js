// Pierwsze kroki na telefonie: tryb bez internetu i podpowiedź, jak dodać aplikację do ekranu początkowego.
navigator.serviceWorker?.register("sw.js");

const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isInstalled = navigator.standalone || matchMedia("(display-mode: standalone)").matches;

// Safari i aplikacja z ekranu początkowego mają OSOBNE dane, więc wpisywanie zaczyna się dopiero po dodaniu.
if (isApple && !isInstalled) {
  document.querySelector("#tabs").hidden = true;
  document.querySelector("#more").hidden = true;
  document.querySelector("#app").innerHTML = `<section>
    <h2>Dodaj aplikację do ekranu początkowego</h2>
    <ol style="padding-left:22px;line-height:1.9">
      <li>Otwórz tę stronę w Safari.</li>
      <li>Dotknij przycisku Udostępnij (kwadrat ze strzałką w górę). Jeśli go nie widzisz, najpierw dotknij trzech kropek.</li>
      <li>Wybierz „Do ekranu początkowego”. Jeśli pojawi się opcja otwierania jako aplikacja internetowa, zostaw ją włączoną.</li>
      <li>Dotknij „Dodaj” i otwieraj aplikację już tylko z ikony.</li>
    </ol>
    <p class="mute">Wyniki zapisują się w aplikacji z ikony. Karta w Safari ich nie widzi, dlatego tutaj nic nie wpisujesz.</p>
  </section>`;
} else {
  import("./js/main.js");
}
