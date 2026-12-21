"""One-request offline bridge for Stable Audio 3 Small SFX and Medium."""

import io
import json
import os
import sys
import threading
import wave


def watch_editor(fd):
    # A Windows virtual environment can have an intermediate launcher.
    # The real interpreter sees EOF even if only the launcher was killed.
    try:
        if os.name == "nt":
            # A blocking CRT read can stall other threads importing native
            # Python packages on Windows. Only look for a broken parent pipe.
            import ctypes
            import msvcrt
            import time

            handle = ctypes.c_void_p(msvcrt.get_osfhandle(fd))
            peek = ctypes.windll.kernel32.PeekNamedPipe
            while peek(handle, None, 0, None, None, None):
                time.sleep(0.2)
        else:
            os.read(fd, 1)
    finally:
        os._exit(1)


def medium_audio(model, prompt, seconds, seed):
    import torch

    # Medium is a general-purpose model. Use the official sound-effect tag once.
    if not prompt.casefold().startswith("tracktype:"):
        prompt = "TrackType: SFX, " + prompt
    # Decode before the SDK clamps peaks. A single gain on both channels
    # preserves the shape and stereo placement of sharp impacts.
    with torch.inference_mode():
        latents = model.generate(prompt=prompt, duration=seconds, seed=seed, return_latents=True)
        decoder = model.model.pretransform
        return decoder.decode(latents.to(next(decoder.parameters()).dtype), chunked=None)


def render(model, request, np):
    seconds = request["seconds"]
    medium = request.get("model") == "medium"
    if medium:
        audio = medium_audio(model, request["prompt"], seconds, request["seed"])
    else:
        audio = model.generate(prompt=request["prompt"], duration=seconds, seed=request["seed"])
    rate = int(model.model.sample_rate)
    frames = int(seconds * rate)
    if not 8000 <= rate <= 96000 or audio.ndim != 3 or audio.shape[0] != 1:
        raise ValueError()
    channels = audio.shape[1]
    if channels not in (1, 2) or audio.shape[2] < frames:
        raise ValueError()
    data = audio[0, :, :frames].detach().cpu().float().numpy().T
    peak = np.max(np.abs(data))
    if not np.isfinite(peak) or peak < 1e-6:
        raise ValueError()
    if medium and peak > 0.98:
        data = data * (0.98 / peak)
    # Pack signed PCM from the low three bytes of each little-endian word.
    words = np.rint(np.clip(data, -1, 1) * 8388607).astype("<i4", order="C")
    pcm = words.view("u1").reshape(-1, 4)[:, :3].tobytes()
    output = io.BytesIO()
    with wave.open(output, "wb") as writer:
        writer.setnchannels(channels)
        writer.setsampwidth(3)
        writer.setframerate(rate)
        writer.writeframes(pcm)
    return output.getvalue()


def main():
    # Third-party progress bars, warnings and native print calls are never
    # mixed with the audio returned to the editor.
    stream = os.fdopen(os.dup(sys.stdout.fileno()), "wb")
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    request = json.loads(sys.stdin.buffer.readline(8192))
    model_id = request.get("model", "small-sfx")
    if model_id not in ("small-sfx", "medium"):
        return 24
    threading.Thread(target=watch_editor, args=(sys.stdin.fileno(),), daemon=True).start()
    try:
        import numpy as np
        from stable_audio_3 import StableAudioModel
    except Exception:
        return 20
    try:
        model = StableAudioModel.from_pretrained(model_id)
    except Exception:
        return 21
    with stream:
        if request.get("check"):
            stream.write(b"ready")
            return 0
        # Generate in sequence to avoid increasing inference batch memory.
        # The editor validates every WAV before offering any of them.
        count = request.get("count", 1)
        if type(count) is not int or not 1 <= count <= 4 or not 0.5 <= request["seconds"] <= 30 / count:
            return 23
        seed = request["seed"]
        for i in range(count):
            request["seed"] = (seed + i) % (2 ** 31)
            try:
                stream.write(render(model, request, np))
            except ValueError:
                return 23
            except Exception:
                return 22
    return 0


if __name__ == "__main__":
    sys.exit(main())
