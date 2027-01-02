# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · **한국어**

**브라우저에서 게임용 3D 효과를 만들어 보세요.** 불꽃과 연기, 움직이는 셰이더를 조합해 여러 각도에서 확인한 뒤 Unreal Engine, Unity, Godot 또는 투명 PNG 시트로 내보낼 수 있습니다.

**[뇌창 발사하기](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance)** · **[Windows x64 다운로드](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS 및 Linux 버전(Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [전체 다운로드](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![블랙홀 주위를 도는 카메라, 번개와 얼음 결정, 붉은 꽃, 빛나는 잉어 한 쌍과 불사조](media/showcase.gif)

*TsubuNova의 셰이더와 파티클로 만든 작품 5개입니다. 직접 작업해 보고 싶다면 [편집할 수 있는 예제](#직접-편집할-수-있는-예제)를 내려받으세요.*

256가지 파츠와 88개 조합 예제로 오프라인에서 제작하세요. API 키, Blender, 게임 엔진이 필요 없습니다.

## 시작하기

[웹 데모](https://tsubunova-demo.h72067341.workers.dev/#weave)를 열어 드래그로 시점을 돌리고 **스페이스바**로 일시 정지하세요. 다른 기기로 옮기기 전에 JSON이나 편집 가능한 PNG로 저장하세요. 게임 내보내기, 플립북, MCP 및 AI 서비스 직접 연결은 다운로드 버전에서 사용할 수 있습니다.

- **Windows x64** — ZIP 파일을 모두 풀고 `TsubuNova.cmd`를 두 번 클릭하면 브라우저가 열립니다.
- **macOS, Linux 또는 소스 코드** — Node.js 22.15 이상을 사용하세요. 압축을 푼 폴더에서 `node server.mjs`를 실행하고 [로컬 편집기](http://127.0.0.1:4317/)를 엽니다.

WebGL 2 지원 브라우저를 사용하세요. 터미널을 열어 두고 종료할 때 Ctrl+C를 누르세요.

**소재만 필요하신가요?** [조합 예제 88개를 한눈에 보세요](media/combinations.png). v5.1.0에서는 `index.ko.html`에서 고를 수 있는 [파츠 256개, 조합 예제 88개, 스킬 10종 및 리플레이가 있는 충돌 예제 10종](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)과 각각 64프레임으로 구성된 [투명 PNG 시트 88개](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)를 받을 수 있습니다.

[다운로드 검증](../CONTRIBUTING.md#verify-a-download) · [SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt)

## 무엇을 할 수 있나요?

**[v5.1.0 새 기능](../CHANGELOG.md)** · 새 충돌 예제 10종을 재생하고 스킬에 맞춰 로컬에서 효과음을 만들어 게임에서 확인하세요. 추가 도구를 설정하면 Codex나 Claude에서 MCP로 동영상을 내보내고 효과음을 생성할 수도 있습니다.

**`main` 변경 사항** · [외부 채팅](guide.ko.md#share)에서 **현재 프로젝트를 기반으로 만들기**를 끄고 전체 프로젝트 JSON을 붙여 넣은 뒤 **미리보기에 적용**을 선택하세요. 배치, 효과음 설정, 마커, 스킬 분기도 함께 저장됩니다. 기존 작업을 보호하며 편집하려면 체크를 유지하세요. **Tab**으로 포커스를 옮기고 **스페이스바**로 선택한 버튼을 누를 수 있습니다. 무대에서는 **스페이스바**로 재생과 일시 정지를, **Shift+F**로 확대 보기를 전환합니다.

**[PixiJS 3D 미리보기](guide.ko.md#pixi3d) (`main`)** · **내보내기 → PixiJS 3D**를 열면 편집 화면의 재생 위치가 유지됩니다. **카메라 초기화**로 레이어 위치와 경로에 맞춰 보세요. **−1**과 **+1**을 누르면 재생이 멈추고 1/60초씩 이동합니다. 렌더링 모드를 바꿔 같은 순간을 비교하세요. ZIP은 CLI 및 MCP와 같은 방식으로 압축하며 용량은 프로젝트에 따라 달라집니다. 다시 내보내면 표시 이름보다 ID를 먼저 찾습니다. 루프 경계에서도 `onCue`는 재생 순서대로 호출되며 업데이트 한 번에 마커당 최대 한 번 호출됩니다.

**간편 → 조합 둘러보기 → 달의 정원**을 열어 꽃잎 색을 바꿔 보세요. 효과음을 켜고 여러 각도에서 확인할 수 있습니다.

![파츠 세 개로 달의 정원을 만들고 저장한 카메라 이동을 재생한 뒤 내보내기 형식을 선택하는 모습](media/studio.gif)

**웹에서 체험하기** · [이온 게이트](https://tsubunova-demo.h72067341.workers.dev/#beam) · [월광참](https://tsubunova-demo.h72067341.workers.dev/#blade)

**스킬 테스트** · 스킬을 고르고 길게 눌러 조준한 뒤 놓으세요. 방어나 지면 충돌을 시험하고 **스킬 편집**을 선택하면 레이어와 이벤트 연결을 가져올 수 있습니다. 효과음은 기본 음소거입니다.

**발사 리플레이** · 발사 후 **발사 리플레이**를 열어 느리게 재생하고 시점을 돌려 효과음이 포함된 동영상을 내보내세요. 기록 JSON과 프로젝트는 따로 저장하세요. 기록을 열면 충돌 편집 대상도 기록된 분기로 바뀝니다. 기록과 동영상은 각각 30초까지입니다.

`main`에서는 스킬 프로젝트를 연 뒤 기록 JSON을 편집기에 끌어다 놓거나 **열기**로 선택하세요. **[플레이 테스트에서 열기](guide.ko.md#playtest)**를 누르면 이 탭의 마지막 기록만 교체됩니다. 프로젝트는 최대 64 KiB, 기록은 최대 256 KiB입니다.

**충돌 예제** · [얼음 거울](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror)에서 **예제 재생**을 눌러 물의 방패가 얼음 화살을 튕겨 내는 모습을 확인하세요. 편집 가능한 예제 10종은 각각 최대 24개 레이어를 지원합니다. 이전 리플레이는 먼저 저장하세요.

**게임에서 스킬 테스트** · **내보내기 → 게임 호환성 확인**에서 설정 단계를 보세요. Unreal 블루프린트에서 **Play Example**을 호출하거나 Unity에서 **Skill Pool Prefab**을 만들거나 Godot .NET에서 `SkillArena.tscn`을 실행하세요. 풀마다 최대 8발입니다. 내보내기 설정만 확인합니다.

<details>
<summary>Stable Audio 3로 로컬에서 효과음 만들기 · Small SFX / Medium 설정 방법 (v5.1.0)</summary>

1. 다운로드 버전에서 **믹스 → 효과음 생성… → Stable Audio 3**을 엽니다. **Small SFX** 또는 **Medium**을 선택하고 **설정 가이드**에서 운영체제에 맞는 명령어를 복사합니다.
2. Hugging Face에서 선택한 모델의 약관을 확인하고 접근 권한을 받습니다. Git과 uv로 편집기 폴더 밖에 Python 환경을 만든 뒤 터미널에서 로그인하고 모델을 다운로드합니다. Python과 모델 가중치는 ZIP에 포함되지 않습니다.
3. 출력된 `TSUBUNOVA_SFX_PYTHON=` 줄을 `server.mjs` 옆의 `.env`에 붙여 넣습니다. Windows 배포판에서는 `app/.env`입니다. 서버를 다시 시작한 뒤 같은 모델을 선택하고 **모델 확인**을 누릅니다.
4. **환경 진단**에서 기기와 캐시를 확인하세요. 여러 소리를 비교할 때는 사용 후 모델 하나를 2분간 메모리에 유지할 수 있습니다.
5. **이 스킬의 효과음 세트 생성**으로 단계별 소리를 만들고 VFX와 미리 들어 보세요. 좋아하는 WAV와 프롬프트는 이 브라우저에 저장할 수 있습니다.
6. [MCP](../mcp/README.md#generate-sound-effects-locally)에서는 클라이언트 시작 설정에 `TSUBUNOVA_SFX_PYTHON`과 `TSUBUNOVA_MCP_STABLE_AUDIO=1`을 추가하세요. 스킬 효과음 세트를 요청하고 `.tsubunova` 파일을 여세요. 한 번에 WAV 4개까지 만들 수 있습니다.

천둥소리를 만들고 [여러 버전을 들어 본 뒤 레이어에 추가하세요](guide.ko.md#audio). 모델별로 한 번씩 다운로드하면 오프라인에서 생성할 수 있습니다. Medium은 메모리를 더 많이 사용합니다.

</details>

[스킬 10종 체험하기](guide.ko.md#playtest) · [파츠로 효과 만들기](guide.ko.md#parts) · [레이저와 빔 조준하기](guide.ko.md#beams) · [레이어와 카메라 움직이기](guide.ko.md#motion) · [이미지, 모델과 셰이더 사용하기](guide.ko.md#art)<br>
[효과음 믹싱과 동영상 만들기](guide.ko.md#audio) · [품질과 렌더링 성능 확인하기](guide.ko.md#quality) · [게임으로 내보내기](guide.ko.md#export) · [PixiJS 3D에서 사용하기](guide.ko.md#pixi3d) · [저장, 공유 및 AI 활용하기](guide.ko.md#share)

Codex나 Claude를 [내장 MCP 서버](../mcp/README.md)에 연결하면 로컬에서 효과를 만들고 미리 보고 내보낼 수 있습니다. “뇌창을 방어할 때 수면에서 반사되게 하고 리플레이를 저장해 줘”라고 요청하세요. 한 번에 최대 30초입니다. 신뢰하는 FFmpeg의 절대 경로를 `TSUBUNOVA_MCP_FFMPEG`에 지정하면 소리와 함께 최대 30초 길이의 MP4도 내보낼 수 있습니다. OpenAI, Claude 또는 Gemini에 직접 연결하면 선택한 자료가 제공업체에 전송되며 요금이 발생할 수 있습니다.

## 게임에 적용하기

| 대상 | 결과물 | 사용 방법 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 플러그인 및 머티리얼 설치 코드 | [Unreal 안내](../unreal/INSTALL.txt) |
| Unity 6 | Built-in, URP 또는 HDRP용 C# 컴포넌트 및 셰이더 | [Unity 안내](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 재사용 가능한 3D 씬, 공간 셰이더 및 회전 미리 보기(.NET 10 SDK) | [Godot 안내](../godot/INSTALL.txt) |
| PixiJS 3D | 오프라인 자체 포함 ZIP(`index.html` + JSON + 로컬 JS를 내장한 단일 `runtime/`, CDN 불필요. `?library=`는 같은 사이트의 검증된 프로젝트 JSON만 로드하며 JS는 로드하지 않음. 미리보기는 분리된 로컬 주소에서 에디터 안에 표시. 서버를 다시 시작한 뒤에는 에디터 페이지를 새로 고쳐야 다시 표시됨) | [PixiJS 3D](guide.ko.md#pixi3d) |
| 플립북 | 고정 시점의 투명 PNG 시트와 프레임 시간 정보가 담긴 JSON | [제작 가이드](guide.ko.md#export) |

**`main`의 PixiJS 3D** · v5.1.0 배포판에는 아직 포함되지 않았습니다. **내보내기 → 게임 호환성 확인 → PixiJS 3D**에서 게임이 처리할 기능을 확인하세요. CLI와 MCP로 스킬 10개와 충돌 예제 10개를 한 번에 내보낼 수 있습니다. ZIP 하나에 작품은 최대 64개, 표면 셰이더는 최대 256종까지 담을 수 있습니다. 기존 ZIP을 다시 내보내면 드롭다운 항목과 프리셋 이름이 일반 텍스트로 표시됩니다.

## 직접 편집할 수 있는 예제

**Aurora Weave** · [편집 가능한 PNG](../examples/AuroraWeave.tsubunova.png) · [프로젝트 JSON](../examples/AuroraWeave.tsubunova.json) · [Azure Helix 예제](../examples/AzureHelix.tsubunova.json)

JSON 또는 편집 가능한 원본 PNG를 여세요. 편집 가능한 PNG에는 숨긴 레이어도 포함됩니다.

<details>
<summary>스킬 10종과 충돌 리플레이 10종 체험하기</summary>

![충돌 예제](../web/impacts.png)

[뇌화로](https://tsubunova-demo.h72067341.workers.dev/#play-arc-furnace) · [얼음 거울](https://tsubunova-demo.h72067341.workers.dev/#play-frost-mirror) · [잿불 부채](https://tsubunova-demo.h72067341.workers.dev/#play-cinder-fan) · [칼날 반격](https://tsubunova-demo.h72067341.workers.dev/#play-blade-parry) · [폭풍 연못](https://tsubunova-demo.h72067341.workers.dev/#play-storm-pool)<br>
[프리즘 폭발](https://tsubunova-demo.h72067341.workers.dev/#play-prism-burst) · [비취 샘](https://tsubunova-demo.h72067341.workers.dev/#play-jade-spring) · [용암 단층](https://tsubunova-demo.h72067341.workers.dev/#play-magma-fault) · [메아리 방벽](https://tsubunova-demo.h72067341.workers.dev/#play-echo-deflect) · [균열 폭풍](https://tsubunova-demo.h72067341.workers.dev/#play-rift-storm)

![스킬 10종 체험하기](../web/skills.png)

[뇌창](https://tsubunova-demo.h72067341.workers.dev/#play-thunder-lance) · [빙정 화살](https://tsubunova-demo.h72067341.workers.dev/#play-rime-arrow) · [태양 불씨](https://tsubunova-demo.h72067341.workers.dev/#play-flare-seed) · [바람 칼날](https://tsubunova-demo.h72067341.workers.dev/#play-gale-crescent) · [파도 방울](https://tsubunova-demo.h72067341.workers.dev/#play-tide-bell)<br>
[프리즘 레일](https://tsubunova-demo.h72067341.workers.dev/#play-prism-rail) · [비취 연꽃](https://tsubunova-demo.h72067341.workers.dev/#play-lotus-bloom) · [단층 망치](https://tsubunova-demo.h72067341.workers.dev/#play-fault-hammer) · [별의 울림](https://tsubunova-demo.h72067341.workers.dev/#play-echo-ring) · [밤의 균열](https://tsubunova-demo.h72067341.workers.dev/#play-night-rift)

</details>

<details>
<summary>편집 가능한 프로젝트와 GIF</summary>

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![파란빛과 금빛으로 움직이는 꽃잎 주위를 도는 카메라](media/astral-bloom.gif) | ![주황색 불티 사이로 회전하며 솟는 황금빛 띠](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![파란 결정맥이 있는 현무암 주위를 도는 카메라](media/crystal-vein.gif) | ![호를 그리며 솟아오르는 청록색 입자 분수](media/spirit-bloom.gif) |

![같은 순간의 Astral Bloom을 여섯 방향에서 본 모습](media/astral-views.png)

</details>

## 관련 자료

- [사용 가이드](guide.ko.md) · [제작 참고서(영어)](authoring.md) · [변경 기록](../CHANGELOG.md)
- [Oxlint로 JavaScript 검사](../CONTRIBUTING.md#check-javascript) · `npm run lint`로 정의되지 않은 이름과 사용하지 않는 변수를 확인하세요.
- [C++와 Wasm 결과 비교](../CONTRIBUTING.md#verification-for-rendering-changes) · C++17을 지원하는 Clang으로 `npm run verify`를 실행하세요. Apple Silicon에서도 같은 허용 오차를 적용하며 반올림 설정은 비교 프로그램에만 사용합니다.
- [MCP 설정과 도구 목록](../mcp/README.md) · [개발과 테스트](../CONTRIBUTING.md)
- [Node.js 24와 Wrangler로 웹 데모를 로컬에서 실행](../CONTRIBUTING.md#check-the-web-demo) · `/#weave`를 열고 편집 가능한 PNG를 저장하세요.
- [Playwright로 Chrome에서 편집기 테스트](../CONTRIBUTING.md#check-the-local-editor)
- [MIT 라이선스](../LICENSE) · [번들 의존성 라이선스 고지](../mcp/THIRD-PARTY.txt) · [미리 듣기 효과음 출처](../web/SOUND-CREDITS.md)
