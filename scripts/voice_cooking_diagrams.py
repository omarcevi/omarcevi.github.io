"""Diagrams for the voice-cooking-assistant guide (Google Cloud architecture style, same look as the
other workshop diagrams; shared drawing code in scripts/gcp_diagram.py).

    python3 scripts/voice_cooking_diagrams.py ~/code/voice-cooking-assistant
writes guide/images/*.svg in that repo; scripts/build_voice_cooking_guide.py copies them into the site.
"""

from __future__ import annotations

import sys
from pathlib import Path

from gcp_diagram import AMBER, BLUE, GREEN, MUTED, RED, Diagram


def architecture() -> Diagram:
    d = Diagram(1280, 600, "Voice cooking assistant: how audio, images and events flow")
    d.zone(20, 44, 290, 520, "Browser · laptop or phone", "user")
    d.card("mic", 38, 92, "Microphone", "AudioWorklet → 16 kHz PCM", glyph="mic", w=254)
    d.card("cam", 38, 172, "Photo · Camera", "JPEG · camera 1 frame/s", glyph="camera", w=254)
    d.card("spk", 38, 318, "Speaker", "24 kHz PCM queue", glyph="speaker", w=254, h=64,
           sub2="cleared at once on interrupted")
    d.card("ui", 38, 410, "Transcript · Timers", "JSON events from the server", glyph="chat", w=254)

    d.zone(350, 44, 540, 520, "Cloud Run · sous-chef   (Step 4: uvicorn in Cloud Shell)", "runtime", icon="cloud_run")
    d.card("up", 372, 120, "upstream()", "WebSocket → queue", glyph="server", w=200, accent=BLUE)
    d.card("down", 372, 340, "downstream()", "events → WebSocket", glyph="server", w=200, accent=BLUE)
    d.card("queue", 640, 120, "LiveRequestQueue", "send_realtime(Blob)", glyph="queue", w=225)
    d.card("live", 640, 232, "runner.run_live()", "sous_chef agent", icon="agents", w=225, h=64, accent=BLUE,
           sub2="BIDI · audio · compression")
    d.card("tools", 640, 360, "Tools", "find_recipe · get_recipe", glyph="tool", w=225, h=64,
           sub2="set_timer · convert_units")
    d.text(372, 482, "On disconnect: queue.close() and the other task is cancelled,", 12, MUTED)
    d.text(372, 500, "so no model session is left open and billing.", 12, MUTED)

    d.zone(930, 44, 330, 520, "Agent Platform · us-central1", "cloud", icon="vertexai")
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


def step1() -> Diagram:
    d = Diagram(1240, 500, "Step 1: talk to a three-line agent in adk web, and interrupt it")
    d.zone(20, 44, 270, 240, "You", "user")
    d.card("you", 38, 92, "You talk", "headphones on", glyph="mic", w=234)
    d.card("ear", 38, 192, "You hear", "short spoken sentences", glyph="speaker", w=234)

    d.zone(320, 44, 520, 240, "Cloud Shell · Web Preview, port 8080", "cloud", icon="cloud_shell")
    d.card("web", 340, 92, "adk web --allow_origins \"*\"", "dev UI: pick sous_chef, press the phone icon",
           glyph="browser", w=480)
    d.card("agent", 340, 192, "Agent(name, model, instruction)", "sous_chef · lab/steps/step1.py", icon="agents",
           w=480, h=64, accent=BLUE, sub2="\"reply in the user's language, one step at a time\"")

    d.zone(870, 44, 350, 240, "Agent Platform · us-central1", "cloud", icon="vertexai")
    d.card("model", 890, 192, "gemini-3.8-live", "audio in, audio out", icon="vertexai_core", w=310, h=64,
           accent=BLUE, sub2="live only: typing gives a 400")

    d.edge("you", "web", "r", "l", num=1)
    d.edge("web", "agent", "b", "t")
    d.edge("agent", "model", "r", "l", num=2, both=True)
    d.edge("agent", "ear", "l", "r", num=3)

    # Interruption timeline
    d.zone(20, 310, 1200, 170, "What an interruption looks like", "region")
    y_agent, y_you = 360, 420
    d.text(40, y_agent + 5, "Agent", 13, MUTED, 500)
    d.text(40, y_you + 5, "You", 13, MUTED, 500)
    d.front.append(f'<rect x="130" y="{y_agent - 10}" width="430" height="20" rx="10" fill="{BLUE}" opacity=".85"/>')
    d.text(150, y_agent + 5, "“Önce soğanı doğra, sonra biberleri…”", 12, "#fff")
    d.front.append(f'<rect x="560" y="{y_agent - 10}" width="200" height="20" rx="10" fill="{BLUE}" opacity=".15"/>')
    d.text(575, y_agent + 5, "rest of the answer, dropped", 11, MUTED, italic=True)
    d.front.append(f'<rect x="520" y="{y_you - 10}" width="260" height="20" rx="10" fill="{AMBER}" opacity=".9"/>')
    d.text(535, y_you + 5, "“Dur, biberim yok.”", 12, "#fff")
    d.front.append(f'<rect x="820" y="{y_agent - 10}" width="380" height="20" rx="10" fill="{BLUE}" opacity=".85"/>')
    d.text(840, y_agent + 5, "“Sorun değil, biber olmadan da olur…”", 12, "#fff")
    d.line([(560, 340), (560, 440)], RED, 1.6, dashed=True)
    d.badge(560, 455, "!", RED)
    d.text(578, 460, "interrupted: the model stops, queued audio is dropped", 12, RED)
    return d


def step2() -> Diagram:
    d = Diagram(1240, 340, "Step 2: pick a prebuilt voice with speech_config")
    d.zone(20, 44, 470, 270, "sous_chef/agent.py", "cloud")
    d.card("gem", 40, 90, "Gemini(model=..., speech_config=...)", "the model object, with settings", icon="agents",
           w=430, h=64, accent=BLUE, sub2="instead of a plain model name")
    d.card("vc", 40, 200, "PrebuiltVoiceConfig(voice_name=\"Kore\")", "change the name, restart adk web",
           glyph="wave", w=430)

    d.zone(530, 44, 690, 270, "Prebuilt voices · the same voice speaks Turkish", "runtime")
    voices = [("Kore", "about 200 Hz · default here", True), ("Puck", "about 110 Hz", False),
              ("Charon", "about 95 Hz", False), ("Aoede", "try it", False)]
    for i, (name, sub, on) in enumerate(voices):
        x = 555 + (i % 2) * 330
        y = 90 + (i // 2) * 100
        d.card(name, x, y, name, sub, glyph="wave", w=305, accent=BLUE if on else None)
    d.text(555, 296, "Pitch measured on our test recordings.", 12, MUTED, italic=True)
    d.edge("gem", "vc", "b", "t")
    d.edge("vc", "Kore", "r", "l", via=[(510, 229), (510, 119)])
    return d


def step3() -> Diagram:
    d = Diagram(1380, 450, "Step 3: tools, and why NON_BLOCKING keeps the agent talking")
    for name, y, kind in [("You", 44, "user"), ("Agent speaks", 134, "region"), ("Tools", 224, "region"),
                          ("Browser", 314, "user")]:
        d.zone(20, y, 1340, 80, name, kind)
    d.card("q", 130, 62, "“Yumurta, domates, biber var.”", None, glyph="mic", w=260, h=44)
    d.card("allergy", 300, 152, "“Alerjin var mı?”", None, glyph="speaker", w=180, h=44)
    d.card("no", 470, 62, "“Yok.”", None, glyph="mic", w=110, h=44)
    d.card("look", 600, 152, "“Bakıyorum…”", "keeps talking", glyph="speaker", w=170, h=44)
    d.card("find", 600, 242, "find_recipe", "NON_BLOCKING", glyph="tool", w=170, h=44, accent=BLUE)
    d.card("names", 800, 152, "“Menemen yapabiliriz.”", None, glyph="speaker", w=210, h=44)
    d.card("get", 1000, 242, "get_recipe", "steps · allergens", glyph="tool", w=170, h=44, accent=BLUE)
    d.card("timer", 1190, 242, "set_timer", "returns at once", glyph="tool", w=150, h=44)
    d.card("ring", 1190, 332, "04:59", "counts down, rings", glyph="timer", w=150, h=44)

    d.edge("q", "allergy", "b", "t", oa=0.75, ob=0.3, num=1)
    d.edge("allergy", "no", "r", "b", ob=0.4)
    d.edge("no", "look", "r", "t", via=[(685, 84)], num=2)
    d.edge("look", "find", "b", "t", label="call")
    d.edge("find", "names", "r", "b", ob=0.3, num=3, badge_at=0.25, label="names only", label_dy=26)
    d.edge("names", "get", "r", "t", via=[(1085, 174)])
    d.edge("get", "timer", "r", "l")
    d.edge("timer", "ring", "b", "t", num=4, label="tool_result")
    d.text(130, 420, "Allergies come first, and the agent never says a dish is safe for an allergy.", 12, MUTED,
           italic=True)
    return d


def step4() -> Diagram:
    d = Diagram(1240, 460, "Step 4: photos and live camera frames go into the same live stream")
    d.zone(20, 44, 370, 390, "Browser", "user")
    d.card("file", 40, 90, "Fotoğraf gönder (send photo)", "from the phone or the disk", glyph="photo", w=330)
    d.card("cam", 40, 180, "Kamera (camera)", "back camera on phones · 1 frame/s", glyph="camera", w=330)
    d.card("resize", 40, 290, "Resize to 1024 px", "JPEG, quality 0.8", glyph="photo", w=330, h=64,
           sub2="sent as JSON {type: image}")

    d.zone(420, 44, 440, 390, "Server · server/main.py", "runtime", icon="cloud_run")
    d.card("check", 440, 90, "_image_blob()", "image/jpeg · under 2 MB", glyph="shield", w=400, h=64,
           accent=BLUE, sub2="starts with FF D8 (a real JPEG)")
    d.card("bad", 440, 200, "error: bad_image", "anything else is refused", glyph="stop", w=400)
    d.card("send", 440, 300, "queue.send_realtime(blob)", "same call as audio", glyph="queue", w=400, h=64,
           accent=BLUE, sub2="audio: audio/pcm;rate=16000")

    d.zone(890, 44, 330, 390, "Agent Platform · us-central1", "cloud", icon="vertexai")
    d.card("model", 910, 300, "gemini-3.8-live", "sees the latest image", icon="vertexai_core", w=290, h=64,
           accent=BLUE, sub2="describes it only when asked")

    d.edge("file", "resize", "l", "l", via=[(30, 119), (30, 322)])
    d.edge("cam", "resize", "b", "t")
    d.edge("resize", "check", "r", "l", via=[(405, 322), (405, 119)], num=1)
    d.edge("check", "bad", "b", "t", dashed=True, label="no", color=RED)
    d.edge("check", "send", "r", "r", ob=0.25, via=[(855, 119), (855, 316)], label="yes", color=GREEN)
    d.edge("send", "model", "r", "l", oa=0.7, num=2, via=[(875, 345), (875, 332)])
    return d


if __name__ == "__main__":
    out = Path(sys.argv[1]).expanduser() / "guide" / "images"
    out.mkdir(parents=True, exist_ok=True)
    for name, fn in [("architecture", architecture), ("step-1", step1), ("step-2", step2),
                     ("step-3", step3), ("step-4", step4)]:
        fn().write(out / f"{name}.svg")
        print("wrote", out / f"{name}.svg")
