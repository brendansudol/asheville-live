import { activeWall } from "@/data/runtime";

export const dynamic = "force-dynamic";

export function GET() {
  const { river } = activeWall();
  if (!river) return new Response(null, { status: 404 });
  // Both values are validated as UUIDs at startup.
  return new Response(
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>River camera</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body {
        margin: 0;
        background: black;
        overflow: hidden;
      }
      #river {
        width: 100vw;
        height: 100dvh;
      }
    </style>
  </head>
  <body>
    <div id="river"></div>
    <script src="https://manage.hdrelay.com/js/hdrelay.js"></script>
    <script>
      // A fragment selects the alternate view. It never supplies a widget ID.
      const id =
        location.hash
          ? "${river.alternate}"
          : "${river.primary}";
      HDRelay.create({ target: "river", id });
      // Only try once. If the provider or browser needs a gesture the
      // native play control remains available in the enlarged view.
      if (new URLSearchParams(location.search).get("autoplay") === "1") {
        let attempts = 0;
        const ready = setInterval(() => {
          const root = document.getElementById("river")?.shadowRoot;
          const video = root?.querySelector("video");
          const play = root?.querySelector(".hdrelay-default-playic");
          if (++attempts >= 100) clearInterval(ready);
          if (!video || !play || !play.offsetWidth || getComputedStyle(play).visibility !== "visible") return;
          clearInterval(ready);
          video.muted = true;
          play.click();
        }, 160);
      }
    </script>
  </body>
</html>
`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    },
  );
}
