# Local data and security

TsubuNova starts an editor service on `127.0.0.1`. Keep it on the local machine. Do not expose it through a public tunnel or reverse proxy. Other local processes can access the service. Close the server when you finish using it.

## What leaves the computer

- Editing, local quality checks, preview rendering and export run locally.
- A connection test sends a request with the selected credential to the provider's model endpoint.
- Direct generation sends the prompt, selected project data and any prepared reference. AI refinement can additionally send frame images and metrics. Costs and retention depend on the provider.
- The optional local sound worker runs Python from the absolute path you configure in `TSUBUNOVA_SFX_PYTHON`. Only point it at a trusted, private environment. Install packages and fetch weights separately. The worker requests offline operation and runs with your account's permissions. Python isolation flags do not sandbox installed code. The browser can choose only `small-sfx` or `medium`. It cannot set the interpreter or a model path. Authenticate with Hugging Face in the setup terminal. Keep its token out of the editor and `.env`.
- Optional cloud sound generation sends the sound description, duration, prompt influence and model ID to the fixed ElevenLabs sound endpoint using a separate key. The provider may retain these inputs and the generated audio. Keep private information out of the description. Opening the panel, editing and saving the key incur no provider request. A cancelled or timed-out generation may still consume credits. Use a dedicated key with sound generation access and a spending limit.
- External chat and MCP use the client you choose. Treat content you paste, shared revisions and tool responses as data available to that client. MCP itself uses local stdio and does not call the generation providers.

## Files to keep private

Use a local `.env` or the editor's API settings. Windows storage encrypts the key and model for the current account. A session key lasts until the server stops. Keep `.env`, account settings, `output/`, `.build/` and the MCP storage directory private. A custom `TSUBUNOVA_MCP_DIR` outside the default output tree needs its own access and ignore rules.

Review JSON projects, names, rendered frames and shader source before sharing them. Engine and flipbook ZIPs include editable project data. Use the [release inventory](scripts/release-files.txt) for source distribution.

## Report a problem

[Report a vulnerability privately on GitHub](https://github.com/HarukiExplorer/tsubunova/security/advisories/new). Avoid posting secrets, personal paths, private projects or exploit details in public issues. Include the affected version, operating system and a minimal reproduction with synthetic inputs.
