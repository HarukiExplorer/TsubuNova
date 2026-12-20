# <img src="../web/mark.svg" alt="" width="32" height="32" align="absmiddle"> TsubuNova

[English](../README.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · **한국어**

**브라우저에서 게임용 3D 효과를 만들어 보세요.** 불꽃과 연기, 움직이는 셰이더를 조합해 여러 각도에서 확인한 뒤 Unreal Engine, Unity, Godot 또는 투명 PNG 시트로 내보낼 수 있습니다.

**[브라우저에서 체험하기](https://tsubunova-demo.h72067341.workers.dev/#weave)** · **[Windows x64 다운로드](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Windows-x64.zip)** · [macOS 및 Linux 버전(Node.js)](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Node.zip) · [전체 다운로드](https://github.com/HarukiExplorer/tsubunova/releases/latest)

![블랙홀 주위를 도는 카메라, 번개와 얼음 결정, 붉은 꽃, 빛나는 잉어 한 쌍과 불사조](media/showcase.gif)

*TsubuNova의 셰이더와 파티클로 만든 작품 5개입니다. 직접 작업해 보고 싶다면 [편집할 수 있는 예제](#직접-편집할-수-있는-예제)를 내려받으세요.*

TsubuNova는 내 컴퓨터에서 실행됩니다. 생성형 AI, 코딩, API 키, 게임 엔진, Blender 없이 오프라인으로 파츠를 조합하고 예제를 편집할 수 있습니다. [MCP](../mcp/README.md)로 Codex나 Claude에서 작업할 수도 있습니다.

## 시작하기

[웹 데모](https://tsubunova-demo.h72067341.workers.dev/#weave)를 열어 드래그로 시점을 돌리고 **스페이스바**로 일시 정지하세요. 다른 기기로 옮기기 전에 JSON이나 편집 가능한 PNG로 저장하세요. 게임 내보내기, 플립북, MCP 및 AI 서비스 직접 연결은 다운로드 버전에서 사용할 수 있습니다.

- **Windows x64** — ZIP 파일을 모두 풀고 `TsubuNova.cmd`를 두 번 클릭하면 브라우저가 열립니다.
- **macOS, Linux 또는 소스 코드** — Node.js 22.15 이상을 사용하세요. 압축을 푼 폴더에서 `node server.mjs`를 실행하고 [로컬 편집기](http://127.0.0.1:4317/)를 엽니다.

WebGL 2를 지원하는 브라우저가 필요합니다. 기본 언어는 영어입니다. 화면 상단의 **English** 메뉴에서 한국어, 日本語, 简体中文으로 바꿀 수 있습니다. 작업하는 동안 터미널을 열어 두고 종료할 때 Ctrl+C를 누르세요.

**[이온 게이트 체험하기](https://tsubunova-demo.h72067341.workers.dev/#beam)** · **빔 유형**을 **나선**에서 **펄스**로 바꾸고 [시작점과 끝점](guide.ko.md#beams)을 지정해 보세요. 웹 체험판과 최신 소스에서 레이저 및 빔 파츠 8개와 조합 예제 8개를 쓸 수 있습니다. v4.6.1 다운로드에는 아직 포함되지 않아 게임용 내보내기에는 최신 소스를 사용하세요.

**발사**에서 ‘표적 옆 이동’을 32 cm, ‘표적 이동 속도 Y’를 60 cm/s로 설정하세요. ‘표적의 이동 위치 조준’을 켜면 빗나가던 발사체가 명중합니다. 궤적과 접촉 시점이 저장되며 실시간 충돌은 게임에서 처리합니다.

[월광참](https://tsubunova-demo.h72067341.workers.dev/#blade)을 열고 회전 수를 음수로 바꾸면 반대로 휘두릅니다. **파츠 → 무기 잔상**에서 8가지 궤적과 조합 예제 8개를 사용해 보세요. 게임 내보내기에는 4.7 버전이 필요합니다.

**트랙 → 게임 이벤트**에서 충전 구간을 반복하고 게임에서 `TriggerEvent("release")`를 호출해 발사하세요. 0.05초 이상인 구간을 내보내기 전에 미리 볼 수 있습니다.

게임에서 매 프레임 `SetWeaponEndpoints(grip, tip)`에 손잡이와 검 끝 좌표를 전달하면 검을 따라 잔상이 생깁니다. 인스턴스당 최대 96개를 기록합니다.

**파츠**에서 `ion-gate`를 검색하면 정확한 결과가 먼저 표시됩니다. 웹 데모의 **내보내기**에서 빔에 필요한 버전을 확인하세요. PC 버전의 **MCP → MCP 기능 확인**에 `tsubunova_capabilities`가 반환하는 `code`를 붙여 넣으세요. 이전 서버를 업데이트한 뒤 다시 연결하세요.

**편집기를 실행하셨나요?** 이 컴퓨터에서 예제를 열고 화면을 드래그해 시점을 돌려 보세요.

[Aurora Weave](http://127.0.0.1:4317/#weave) · [Ember Cascade](http://127.0.0.1:4317/#cascade) · [Moon Garden](http://127.0.0.1:4317/#garden) · [Astral Bloom](http://127.0.0.1:4317/#shader) · [Crystal Vein](http://127.0.0.1:4317/#stone) · [Azure Helix](http://127.0.0.1:4317/#helix) · [Ion Gate](http://127.0.0.1:4317/#beam)

**소재만 필요하신가요?** [조합 예제 88개를 한눈에 보세요](media/combinations.png). v4.6.1에서는 `index.ko.html`에서 고를 수 있는 [편집 가능한 작품 312개](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Parts.zip)와 각각 64프레임으로 구성된 [투명 PNG 시트 72개](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/TsubuNova-Flipbooks.zip)를 받을 수 있습니다.

[SHA256SUMS.txt](https://github.com/HarukiExplorer/tsubunova/releases/latest/download/SHA256SUMS.txt)로 [다운로드한 파일을 확인](../CONTRIBUTING.md#verify-a-download)하세요. v4.6.1부터는 각 파일을 만든 GitHub Actions 워크플로와 소스 커밋도 확인할 수 있습니다.

**v4.6.1 수정 사항** · 다운로드 버전의 [내보내기 → 플립북](guide.ko.md#export)에서 구간을 줄여 내보내면 `Atlas.json`에 `loop: false`가 기록됩니다. 전체 구간을 내보내면 프로젝트의 반복 설정이 유지됩니다.

**[사용 가이드](guide.ko.md)** · [변경 기록](../CHANGELOG.md)

## 첫 효과 만들기

![파츠 세 개로 달의 정원을 만들고 저장한 카메라 이동을 재생한 뒤 내보내기 형식을 선택하는 모습](media/studio.gif)

파츠 3개가 개별 편집이 가능한 레이어 5개로 펼쳐집니다. [달의 정원 프로젝트 받기](../examples/MoonGarden.tsubunova.json)

1. **간편 → 조합 둘러보기**에서 ‘달의 정원’을 고르세요. 전체 모드에서는 **파츠 → 새 효과 → 조합 예제**에서도 같은 카드를 찾을 수 있습니다.
2. **SE**를 켜고 미리 보기를 드래그해 빛나는 꽃술을 감싸는 꽃잎을 여러 각도에서 확인하세요. 빛을 은은하게 하려면 ‘별가루’의 **시작 시간**을 **0.8초**로, **밝기**를 **0.4배**로 설정하세요.
3. **적용**을 누르면 파츠 3개가 편집 가능한 레이어 5개로 펼쳐집니다. 꽃잎 색을 바꿔 보세요. **전체 → 연동 및 곡선**에서 시간에 따라 값이 변하도록 설정할 수 있습니다.
4. 스페이스바로 일시 정지하고 드래그해 꽃잎을 옆이나 위에서 살펴보세요. 다운로드 버전의 **품질 검사**에서는 6개 시점과 6개 방향을 비교할 수 있습니다.
5. **저장**을 누르면 다시 편집할 수 있는 `.tsubunova.json` 파일이 다운로드됩니다. 다른 작품으로 전환하기 전에 저장하세요. **열기**에서 기존 `.flux.json` 파일도 불러올 수 있습니다.

[추가 사용 예시](guide.ko.md#motion)

## 무엇을 할 수 있나요?

| 하고 싶은 일 | 이렇게 해 보세요 |
| --- | --- |
| [파츠로 효과 만들기](guide.ko.md#parts) | **폭풍 코어**의 파츠를 조합해 마법 효과의 색을 바꿉니다. |
| [레이어와 카메라 움직이기](guide.ko.md#motion) | **Pulse Relay** 그래프에서 섬광과 불꽃을 연결합니다. |
| [이미지, 모델과 셰이더 사용하기](guide.ko.md#art) | PNG, SVG, OBJ 또는 GLB를 불러와 재질을 바꿔 봅니다. |
| [효과음 믹싱과 동영상 만들기](guide.ko.md#audio) | 충돌음을 들으며 WAV를 다듬고 회전하는 카메라로 동영상을 저장합니다. |
| [품질과 렌더링 성능 확인하기](guide.ko.md#quality) | 여섯 방향에서 형태를 확인하고 가벼운 버전과 비교합니다. |
| [게임으로 내보내기](guide.ko.md#export) | 효과 ID를 유지한 채 게임의 효과를 업데이트합니다. |
| [저장, 공유 및 AI 활용하기](guide.ko.md#share) | 편집 가능한 PNG나 재사용할 파츠 팩을 공유합니다. |

## 게임에 적용하기

**내보내기**를 누르고 대상을 선택하세요. 카메라가 효과 주위를 움직이는 게임이라면 엔진에 맞는 3D 패키지를 사용하세요. 2D 게임이나 UI 애니메이션에는 한 방향에서 본 프레임을 투명 PNG 한 장에 담은 플립북이 편리합니다. 모든 ZIP에 프로젝트 파일이 들어 있어 나중에 수정하거나 다른 형식으로 내보낼 수 있습니다.

| 대상 | 결과물 | 사용 방법 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 플러그인 및 머티리얼 설치 코드 | [Unreal 안내](../unreal/INSTALL.txt) |
| Unity 6 | Built-in, URP 또는 HDRP용 C# 컴포넌트 및 셰이더 | [Unity 안내](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 재사용 가능한 3D 씬, 공간 셰이더 및 회전 미리 보기(.NET 10 SDK) | [Godot 안내](../godot/INSTALL.txt) |
| 플립북 | 고정 시점의 투명 PNG 시트와 프레임 시간 정보가 담긴 JSON | [제작 가이드](guide.ko.md#export) |

**발사**로 만든 궤적을 편집하고 **내보내기**에서 `ChargeComplete()`와 `Hit()` 연동을 확인하세요. 발사체를 마법진의 종료 시점에 연결하세요. 빗나가면 발사 이벤트만 있습니다.

빔의 **3차 베지어 경로**에서 시작 Y를 60, 끝 Y를 −60으로 설정하고 카메라를 돌려 보세요. 게임에서 대상을 지정한 단독 빔은 직선으로 바뀝니다.

**3D 변환**에서 레이어를 이동하거나 회전하고 경로까지 함께 확대할 수 있습니다. 연결된 연기는 상위 레이어를 따릅니다. 렌즈 마스크는 제외됩니다.

전체 모드에서 **W**로 이동, **E**로 회전, **R**로 크기 조정, **P**로 경로를 편집하세요. 핸들을 드래그하고 Esc로 취소할 수 있습니다. 가이드는 내보내기에 포함되지 않습니다.

## 직접 편집할 수 있는 예제

![청록색과 금빛 띠가 보랏빛 별을 감싸는 Aurora Weave](../examples/AuroraWeave.tsubunova.png)

**Aurora Weave** · [편집 가능한 PNG](../examples/AuroraWeave.tsubunova.png) · [프로젝트 JSON](../examples/AuroraWeave.tsubunova.json)

**도움말 및 단축키 → Aurora Weave 열기**를 선택하면 8초짜리 효과가 반복 재생됩니다. **Silk → 셰이더 편집 → 노드**를 열고 하단 메뉴에서 `wave`를 선택하세요. 첫 번째 입력값을 `0.49`에서 `0.22`로 바꾸면 빛의 띠가 더 완만하게 휘어집니다.

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![파란빛과 금빛으로 움직이는 꽃잎 주위를 도는 카메라](media/astral-bloom.gif) | ![주황색 불티 사이로 회전하며 솟는 황금빛 띠](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![파란 결정맥이 있는 현무암 주위를 도는 카메라](media/crystal-vein.gif) | ![호를 그리며 솟아오르는 청록색 입자 분수](media/spirit-bloom.gif) |

표에서 제목을 눌러 원본 JSON 파일을 내려받은 다음 편집기로 드래그하세요. Astral Bloom에서는 시점을 돌리는 동안 꽃잎이 펼쳐집니다. Crystal Vein에서는 가만히 있는 바위 표면의 빛이 각도에 따라 달라집니다.

[Azure Helix 예제](../examples/AzureHelix.tsubunova.json)

<details>
<summary>같은 순간의 Astral Bloom을 여섯 방향에서 보기</summary>

1.2초에 멈춘 모습입니다. 위쪽은 정면, 오른쪽, 뒷면이며 아래쪽은 왼쪽, 위, 아래입니다.

![같은 순간의 Astral Bloom을 여섯 방향에서 본 모습](media/astral-views.png)

[카메라 확인](guide.ko.md#quality)

</details>

## AI와 함께 만들기 (선택 사항)

> 파란 수정이 나타나고 0.5초 뒤에 보라색 번개가 주위를 감도는 마법을 만들어 줘. 불꽃이 수정을 가리지 않게 하고 정면과 위에서 보여 줘.

MCP에 연결된 클라이언트에서 이렇게 요청해 보세요. 편집기의 AI 패널에서도 효과를 생성할 수 있습니다. **사용자 지정 셰이더 생성**을 선택하면 AI에 움직이는 표면 무늬도 요청할 수 있습니다.

- **[MCP](../mcp/README.md)를 통한 Codex 또는 Claude 사용** — 클라이언트의 모델이 로컬 도구를 호출해 프로젝트를 생성하고 미리보기, 비교, 내보내기를 수행합니다. TsubuNova에 별도 API 키를 설정할 필요가 없습니다. 상단의 **MCP**에서 같은 컴퓨터의 클라이언트와 프로젝트 버전을 공유하세요.
- **외부 채팅** — 생성된 지시문을 채팅에 복사하고 응답으로 받은 JSON을 TsubuNova에 붙여넣습니다.
- **API 직접 사용** — **API 설정**에서 OpenAI, Claude, Gemini 중 하나를 선택한 뒤 모델과 키를 설정합니다. 서버를 종료할 때까지만 사용하거나 Windows 계정별로 암호화해 저장할 수 있습니다. [환경 변수 예시](../.env.example)도 참고하세요.

직접 생성 시 프롬프트와 선택한 입력이 제공업체에 전송됩니다. AI 개선을 사용하면 미리보기 프레임도 전송되며 추가 요금이 발생할 수 있습니다. 편집, 로컬 검사 및 내보내기는 키 없이 오프라인에서도 사용할 수 있습니다.

Windows에서 평소처럼 리비전을 저장하거나 ZIP을 내보내세요. 하드 링크를 사용할 수 없으면 Windows PowerShell로 같은 폴더 안에서 파일 이동을 시도합니다. 두 방법 모두 차단되면 기존 파일을 덮어쓰지 않고 실패합니다. 이 작업 중에도 MCP는 다른 요청을 처리할 수 있습니다. 파일 이동은 각각 최대 10초까지 기다립니다. 게임 ZIP과 매니페스트는 따로 저장됩니다.

## 작품 공유하기

**원본 PNG를 파일로 보내세요.** 숨긴 레이어, 이름, 셰이더 코드, 표지 시점까지 전체 프로젝트가 들어 있습니다. 이미지 크기를 바꾸거나 다시 게시하면 편집 정보가 사라질 수 있습니다. API 설정, 참조 자료와 로컬 기록은 포함되지 않습니다.

마법이나 날씨 효과, 독특한 연출을 만들었다면 **#TsubuNova** 태그로 짧은 영상을 공유해 보세요. 누구나 쓸 수 있는 예제로 기여하려면 편집 가능한 JSON, 미리 보기와 카메라 각도를 [풀 리퀘스트](../CONTRIBUTING.md)에 첨부해 주세요.

파츠를 제출한 뒤 풀 리퀘스트의 **Checks → Review instructions**를 확인하세요. 병합하려면 저장소 소유자가 최신 커밋을 승인해야 합니다.

## 관련 자료

- [사용 가이드](guide.ko.md) · [제작 참고서(영어)](authoring.md) · [변경 기록](../CHANGELOG.md)
- [MCP 설정과 도구 목록](../mcp/README.md) · [개발과 테스트](../CONTRIBUTING.md)
- [MIT 라이선스](../LICENSE) · [번들 의존성 라이선스 고지](../mcp/THIRD-PARTY.txt) · [미리 듣기 효과음 출처](../web/SOUND-CREDITS.md)

<details>
<summary>소스에서 개발하기</summary>

개발 의존성을 설치한 후 `npm run lint`, `npm run typecheck`, `npm run test:coverage`를 실행하세요. 브라우저와 C# 검사에는 Chrome과 .NET이 별도로 필요합니다.

[브라우저 테스트 준비](../CONTRIBUTING.md#check-the-local-editor)를 마친 후 `node demo/check-editor.mjs`를 실행하면 패널별 결과를 볼 수 있습니다. Chrome은 임시 프로필과 합성 오디오를 사용합니다.

Node 24와 [지정된 버전의 Wrangler](../demo/package.json)로 [웹 데모를 로컬에서 실행](../CONTRIBUTING.md#check-the-web-demo)한 뒤 로컬 서버의 `/#beam`을 열어 이온 게이트를 체험해 보세요. Cloudflare 계정이나 배포는 필요하지 않습니다.

[JavaScript 검사](../CONTRIBUTING.md#check-javascript) · [C# 빌드](../CONTRIBUTING.md#check-the-managed-export)

</details>
