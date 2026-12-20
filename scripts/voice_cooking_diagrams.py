"""Diagrams for the voice-cooking-assistant guide (Google Cloud architecture style, same look as the
other workshop diagrams; shared drawing code in scripts/gcp_diagram.py).

    python3 scripts/voice_cooking_diagrams.py ~/code/voice-cooking-assistant
writes guide/images/*.svg in that repo; scripts/build_voice_cooking_guide.py copies them into the site.
"""

from __future__ import annotations

import sys
from pathlib import Path

from gcp_diagram import BLUE, MUTED, Diagram


def architecture() -> Diagram:
    d = Diagram(1280, 600, "Voice cooking assistant: how audio, images and events flow")
    d.zone(20, 44, 290, 520, "Browser · laptop or phone", "user")
    d.card("mic", 38, 92, "Microphone", "AudioWorklet → 16 kHz PCM", w=254)
    d.card("cam", 38, 172, "Photo · Camera", "JPEG · camera 1 frame/s", w=254)
    d.card("spk", 38, 318, "Speaker", "24 kHz PCM queue", w=254, h=64, sub2="cleared at once on interrupted")
    d.card("ui", 38, 410, "Transcript · Timers", "JSON events from the server", w=254)

    d.zone(350, 44, 540, 520, "Cloud Run · sous-chef   (Step 4: uvicorn in Cloud Shell)", "runtime", icon="cloud_run")
    d.card("up", 372, 120, "upstream()", "WebSocket → queue", w=200, accent=BLUE)
    d.card("down", 372, 340, "downstream()", "events → WebSocket", w=200, accent=BLUE)
    d.card("queue", 640, 120, "LiveRequestQueue", "send_realtime(Blob)", w=225)
    d.card("live", 640, 232, "runner.run_live()", "sous_chef agent", w=225, h=64, accent=BLUE,
           sub2="BIDI · audio · compression")
    d.card("tools", 640, 360, "Tools", "find_recipe · get_recipe", w=225, h=64, sub2="set_timer · convert_units")
    d.text(372, 482, "On disconnect: queue.close() and the other task is cancelled,", 12, MUTED)
    d.text(372, 500, "so no model session is left open and billing.", 12, MUTED)

    d.zone(930, 44, 330, 520, "Agent Platform · us-central1", "cloud")
    d.card("model", 950, 232, "gemini-3.8-live", "Gemini Live API", icon="vertexai_core", w=290, h=64,
           accent=BLUE, sub2="no API key: your project's IAM")

    d.edge("mic", "up", "r", "l", num=1, ob=0.3, label="binary: audio")
    d.edge("cam", "up", "r", "l", num=2, oa=0.5, ob=0.8, label="JSON: image", label_dy=34, badge_at=0.35)
    d.edge("up", "queue", "r", "l")
    d.edge("queue", "live", "b", "t")
    d.edge("live", "model", "r", "l", num=3, both=True)
    d.edge("live", "tools", "b", "t", label="function calls")
    d.edge("live", "down", "l", "r", num=4, ob=0.3, via=[(606, 264), (606, 357)], label="events")
    d.edge("down", "spk", "l", "r", num=5, oa=0.35, label="binary: audio", via=[(330, 360), (330, 350)])
    d.edge("down", "ui", "l", "r", oa=0.8, label="JSON: text · tools · interrupted", label_dy=18,
           via=[(330, 386), (330, 439)])

    d.legend(950, 340, [
        "Mic audio streams up",
        "Photos and frames too",
        "Audio, images in; audio out",
        "Model and tool events",
        "Audio back; dropped on interrupt",
    ], 290, title="Flow")
    return d


if __name__ == "__main__":
    out = Path(sys.argv[1]).expanduser() / "guide" / "images"
    out.mkdir(parents=True, exist_ok=True)
    architecture().write(out / "architecture.svg")
    print("wrote", out / "architecture.svg")
