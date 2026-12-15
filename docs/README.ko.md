# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · **한국어**

**브라우저에서 게임용 3D 효과를 만들어 보세요.** 불꽃과 연기, 움직이는 셰이더를 조합해 여러 각도에서 확인한 뒤 Unreal Engine, Unity, Godot 또는 투명 PNG 시트로 내보낼 수 있습니다.

**[Windows x64 다운로드](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS 및 Linux 버전(Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [전체 다운로드](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![블랙홀 주위를 도는 카메라, 번개와 얼음 결정, 붉은 꽃, 빛나는 잉어 한 쌍과 불사조](media/showcase.gif)

*TsubuNova의 셰이더와 파티클로 만든 작품 5개입니다. 직접 작업해 보고 싶다면 [편집할 수 있는 예제](#직접-편집할-수-있는-예제)를 내려받으세요.*

TsubuNova는 내 컴퓨터에서 실행됩니다. 코딩이나 API 키, 게임 엔진, Blender 없이 파츠 120개와 조합 예제 24개를 모두 오프라인으로 사용할 수 있습니다. [MCP](../mcp/README.md)로 Codex나 Claude에서 작업할 수도 있습니다.

**v2.1.0의 새 기능** · **V**를 눌러 시점을 저장하고 카메라 이동을 재생할 수 있습니다. 프리셋 6개를 새롭게 다듬고 썸네일을 미리 만들어 시작 시간을 줄였습니다. ‘서리 폭발’에서 **SE**를 켜고 Home 키를 눌러 얼음이 솟아오르며 갈라지는 소리를 들어 보세요. 처음에는 음소거 상태입니다. 효과음은 편집기에서만 들을 수 있으며 프로젝트와 내보낸 파일에는 포함되지 않습니다.

## 시작하기

- **Windows x64** — ZIP 파일을 모두 풀고 `TsubuNova.cmd`를 두 번 클릭하면 브라우저가 열립니다.
- **macOS, Linux 또는 소스 코드** — Node.js 22.15 이상을 사용하세요. 압축을 푼 폴더에서 `node server.mjs`를 실행하고 [로컬 편집기](http://127.0.0.1:4317/)를 엽니다.

WebGL 2를 지원하는 브라우저가 필요합니다. 기본 언어는 영어입니다. 화면 상단의 **English** 메뉴에서 한국어, 日本語, 简体中文으로 바꿀 수 있습니다. 작업하는 동안 터미널을 열어 두고 종료할 때 Ctrl+C를 누르세요.

**편집기를 실행하셨나요?** 이 컴퓨터에서 예제를 열고 화면을 드래그해 시점을 돌려 보세요.

[Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix)

**소재만 필요하신가요?** 두 버전 모두 모든 파츠와 조합 예제를 포함합니다. [예제 24개를 한눈에 보거나](media/combinations.png) [편집 가능한 작품 144개](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)를 내려받아 `index.ko.html`에서 골라 보세요. 이미지가 필요하면 각각 64프레임으로 구성된 [투명 PNG 시트 24개](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)를 바로 쓸 수 있습니다.

## 첫 효과 만들기

![파츠 세 개로 달의 정원을 만들고 저장한 카메라 이동을 재생한 뒤 내보내기 형식을 선택하는 모습](media/studio.gif)

파츠 3개가 개별 편집이 가능한 레이어 5개로 펼쳐집니다. [달의 정원 프로젝트 받기](../examples/MoonGarden.tsubunova.json)

1. **파츠**에서 **새 효과**를 선택하세요. 카테고리를 ‘전체’에서 ‘조합 예제’로 바꾸고 ‘달의 정원’을 고릅니다.
2. **SE**를 켜고 미리 보기를 드래그해 빛나는 꽃술을 감싸는 꽃잎을 여러 각도에서 확인하세요. 빛을 은은하게 하려면 ‘별가루’의 **시작 시간**을 **0.8초**로, **밝기**를 **0.4배**로 설정하세요.
3. **적용**을 누르면 파츠 3개가 편집 가능한 레이어 5개로 펼쳐집니다. 꽃잎 색을 바꾸거나 **연동 및 곡선**에서 시간에 따라 값이 변하도록 설정하세요.
4. 스페이스바로 일시 정지한 뒤 **품질 검사**를 엽니다. 여섯 시점과 여섯 방향의 모습을 비교할 수 있습니다. 옆에서 잘 보이지 않는 평면 무늬에는 3D 표면을 적용해 보세요.
5. **저장**을 누르면 다시 편집할 수 있는 `.tsubunova.json` 파일이 다운로드됩니다. 다른 작품으로 전환하기 전에 저장하세요. **열기**에서 기존 `.flux.json` 파일도 불러올 수 있습니다.

꽃잎을 서서히 밝히려면 꽃잎 레이어에서 **연동 및 곡선 → 발광 및 밀도**를 열고 **페이드 인·아웃**을 선택하세요. 가운데 두 점을 움직여 밝기를 유지할 시간을 조절할 수 있습니다. 선택한 곡선이 교체되며 **실행 취소**로 되돌릴 수 있습니다.

**카메라를 움직여 보세요.** ‘달의 정원’에서 **V**를 누르고 **예제 시점 불러오기** → **카메라 이동 재생**을 선택하세요. **1, 2, 3**을 누르면 각 시점에서 일시 정지합니다. 저장한 시점이 있다면 **열기**로 [MoonGarden.views.json](../examples/MoonGarden.views.json)을 불러와 교체할 수 있습니다. 세 시점은 이 브라우저의 모든 프로젝트에서 공유됩니다. FFmpeg로 [MP4를 렌더링](authoring.md#save-and-replay-camera-views)할 수 있습니다. 게임에서는 엔진의 카메라를 사용합니다.

## 무엇을 할 수 있나요?

| 하고 싶은 일 | 이렇게 해 보세요 |
| --- | --- |
| 마법이나 보호막 만들기 | 14개 카테고리의 파츠 120개를 조합하거나 조합 예제 24개 중 하나를 바꿔 보세요. ‘폭풍 코어’에서 수정이 먼저 나타나고 번개가 뒤따르게 할 수 있습니다. |
| 타격감 살리기 | 보호막이 깨지는 순간 충격파가 퍼지고 섬광이 사라질 때 불꽃이 튀도록 연결하세요. 곡선으로 빛이 약해지는 속도도 조절할 수 있습니다. |
| 장면에 움직임 더하기 | 비와 꽃잎을 겹치거나 ‘대지의 균열’에서 바위 주위를 돌아보세요. 바위가 떠오르면 갈라진 틈이 붉게 빛나고, 이내 바위가 먼지 속으로 가라앉습니다. |
| 시점에 따른 차이 확인하기 | 원하는 순간에 일시 정지한 뒤 카메라를 돌리거나 여섯 방향을 비교하세요. 옆에서 볼 때 사라지는 무늬를 찾을 수 있습니다. |
| 편집 후 같은 구도에서 보기 | 일시 정지하고 **Shift + 1**로 저장하세요. 빛의 세기를 바꾸고 카메라를 돌린 다음 **1**로 같은 각도, 배율, 시간에 돌아갈 수 있습니다. |
| 소리로 타이밍 맞추기 | **파츠**에서 ‘폭풍 코어’를 고르고 **SE**를 켜세요. 번개가 치는 시작 시간을 바꾸고 다시 재생해 차이를 들어 보세요. |
| AI와 다른 버전 만들기 | MCP로 연결한 Codex나 Claude에 원하는 변화를 말로 설명하세요. 여러 결과를 비교한 뒤 색과 움직임을 직접 다듬을 수 있습니다. |

## 게임에 적용하기

**내보내기**를 누르고 대상을 선택하세요. 카메라가 효과 주위를 움직이는 게임이라면 엔진에 맞는 3D 패키지를 사용하세요. 2D 게임이나 UI 애니메이션에는 한 방향에서 본 프레임을 투명 PNG 한 장에 담은 플립북이 편리합니다. 모든 ZIP에 프로젝트 파일이 들어 있어 나중에 수정하거나 다른 형식으로 내보낼 수 있습니다.

| 대상 | 결과물 | 사용 방법 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 플러그인 및 머티리얼 설치 코드 | [Unreal 안내](../unreal/INSTALL.txt) |
| Unity 6 | 빌트인 렌더 파이프라인용 C# 컴포넌트 및 셰이더 | [Unity 안내](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 재사용 가능한 3D 씬, 공간 셰이더 및 회전 미리 보기(.NET 10 SDK) | [Godot 안내](../godot/INSTALL.txt) |
| 플립북 | 고정 시점의 투명 PNG 시트와 프레임 시간 정보가 담긴 JSON | [제작 가이드](authoring.md) |

## 직접 편집할 수 있는 예제

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![파란빛과 금빛으로 움직이는 꽃잎 주위를 도는 카메라](media/astral-bloom.gif) | ![주황색 불티 사이로 회전하며 솟는 황금빛 띠](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![파란 결정맥이 있는 현무암 주위를 도는 카메라](media/crystal-vein.gif) | ![호를 그리며 솟아오르는 청록색 입자 분수](media/spirit-bloom.gif) |

표에서 제목을 눌러 원본 JSON 파일을 내려받은 다음 편집기로 드래그하세요. Astral Bloom에서는 시점을 돌리는 동안 꽃잎이 펼쳐집니다. Crystal Vein에서는 가만히 있는 바위 표면의 빛이 각도에 따라 달라집니다.

<details>
<summary>같은 순간의 Astral Bloom을 여섯 방향에서 보기</summary>

1.2초에 멈춘 모습입니다. 위쪽은 정면, 오른쪽, 뒷면이며 아래쪽은 왼쪽, 위, 아래입니다.

![같은 순간의 Astral Bloom을 여섯 방향에서 본 모습](media/astral-views.png)

이 예제나 직접 만든 프로젝트로 [266개 방향 검사](authoring.md#reproduce-the-full-camera-sweep)를 실행할 수 있습니다. 각도, 시간, 투영 방식별 측정값은 CSV 파일에 저장됩니다.

</details>

## AI와 함께 만들기 (선택 사항)

> 파란 수정이 나타나고 0.5초 뒤에 보라색 번개가 주위를 감도는 마법을 만들어 줘. 불꽃이 수정을 가리지 않게 하고 정면과 위에서 보여 줘.

MCP에 연결된 클라이언트에서 이렇게 요청해 보세요. 편집기의 AI 패널에서도 효과를 생성할 수 있습니다. **사용자 지정 셰이더 생성**을 선택하면 AI에 움직이는 표면 무늬도 요청할 수 있습니다.

- **[MCP](../mcp/README.md)를 통한 Codex 또는 Claude 사용** — 클라이언트의 모델이 로컬 도구를 호출해 프로젝트를 생성하고 미리보기, 비교, 내보내기를 수행합니다. TsubuNova에 별도 API 키를 설정할 필요가 없습니다. 상단의 **MCP**에서 같은 컴퓨터의 클라이언트와 프로젝트 버전을 공유하세요.
- **외부 채팅** — 생성된 지시문을 채팅에 복사하고 응답으로 받은 JSON을 TsubuNova에 붙여넣습니다.
- **API 직접 사용** — **API 설정**에서 OpenAI, Claude, Gemini 중 하나를 선택한 뒤 모델과 키를 설정합니다. 서버를 종료할 때까지만 사용하거나 Windows 계정별로 암호화해 저장할 수 있습니다. [환경 변수 예시](../.env.example)도 참고하세요.

직접 생성 시 프롬프트와 선택한 입력이 제공업체에 전송됩니다. AI 개선을 사용하면 미리보기 프레임도 전송되며 추가 요금이 발생할 수 있습니다. 편집, 로컬 검사 및 내보내기는 키 없이 오프라인에서도 사용할 수 있습니다.

## 작품 공유하기

마법이나 날씨 효과, 독특한 연출을 만들었다면 **#TsubuNova** 태그로 짧은 영상을 공유해 보세요. 누구나 쓸 수 있는 예제로 기여하려면 편집 가능한 JSON, 미리 보기와 카메라 각도를 [풀 리퀘스트](../CONTRIBUTING.md)에 첨부해 주세요.

## 관련 자료

- [제작, 셰이더 및 렌더링](authoring.md) · [Azure Helix 예제](../examples/AzureHelix.tsubunova.json)
- [MCP 설정과 도구 목록](../mcp/README.md) · [개발과 테스트](../CONTRIBUTING.md)
- [MIT 라이선스](../LICENSE) · [번들 의존성 라이선스 고지](../mcp/THIRD-PARTY.txt) · [미리 듣기 효과음 출처](../web/SOUND-CREDITS.md)
