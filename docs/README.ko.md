# TsubuNova

[English](../README.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md) · **한국어**

TsubuNova는 브라우저에서 실행하는 로컬 3D 시각 효과 편집기입니다. 원하는 각도에서 효과를 확인하고 Unreal Engine C++ 플러그인, Unity C# 에셋, Godot .NET 3D 씬 또는 투명 PNG 플립북으로 내보낼 수 있습니다. 제작과 미리보기에는 게임 엔진이나 Blender가 필요하지 않습니다.

![브라우저에서 파츠 세 개를 합치고 시점을 돌린 뒤 내보내기 창을 여는 모습](media/studio.gif)

영상에 나온 다섯 레이어의 작품 [Moon Garden](../examples/MoonGarden.tsubunova.json)을 열어 보세요. 직접 조합할 때는 별가루 밝기를 **0.6배**로 설정하면 같은 모습을 볼 수 있습니다.

## 예제 효과

| **[Astral Bloom](../examples/AstralBloom.tsubunova.json)** | **[Solar Vortex](media/solar-vortex.tsubunova.json)** |
| :---: | :---: |
| ![파란빛과 금빛으로 움직이는 꽃잎 주위를 도는 카메라](media/astral-bloom.gif) | ![주황색 불티 사이로 회전하며 솟는 황금빛 띠](media/solar-vortex.gif) |
| **[Crystal Vein](../examples/Stone.tsubunova.json)** | **[Spirit Bloom](media/spirit-bloom.tsubunova.json)** |
| ![파란 결정맥이 있는 현무암 주위를 도는 카메라](media/crystal-vein.gif) | ![호를 그리며 솟아오르는 청록색 입자 분수](media/spirit-bloom.gif) |

위 애니메이션은 모두 TsubuNova로 렌더링했습니다. 제목을 선택하고 원본 JSON 파일을 내려받아 편집기로 끌어 놓으면 직접 수정할 수 있습니다. Astral Bloom은 움직이는 꽃잎 주위를, Crystal Vein은 정지된 메시 주위를 카메라가 한 바퀴 도는 모습입니다.

<details>
<summary>같은 순간의 꽃을 여섯 방향에서 보기</summary>

1.2초에 멈춘 모습입니다. 위쪽은 정면, 오른쪽, 뒷면이며 아래쪽은 왼쪽, 위, 아래입니다.

![같은 순간의 Astral Bloom을 여섯 방향에서 본 모습](media/astral-views.png)

이 예제나 직접 만든 프로젝트로 [266개 방향 검사](authoring.md#reproduce-the-full-camera-sweep)를 실행할 수 있습니다. 각도, 시간, 투영 방식별 측정값은 CSV 파일에 저장됩니다.

</details>

## 편집기 실행

Node.js 22.15 이상과 WebGL 2를 지원하는 브라우저가 필요합니다. 저장소에 컴파일된 WebAssembly 커널과 MCP 런타임이 포함되어 있어 저장소를 복제하거나 ZIP을 푼 후 바로 실행할 수 있습니다.

```sh
node server.mjs
```

[127.0.0.1:4317](http://127.0.0.1:4317/)을 엽니다. Windows에서는 [TsubuNova.cmd](../TsubuNova.cmd)를 두 번 클릭하면 서버와 브라우저가 열립니다. 서버를 종료하려면 터미널에서 Ctrl+C를 누르세요.

기본 언어는 영어입니다. 상단의 **English** 메뉴에서 한국어, 日本語 또는 简体中文으로 전환할 수 있습니다. 선택한 언어는 브라우저에 저장됩니다.

## 효과 편집

**파츠**에서 API 키 없이 14개 카테고리의 내장 소재 120개를 조합할 수 있습니다. **새 효과**를 선택하고 ‘빛의 꽃잎’, ‘보랏빛 고리’, ‘별가루’를 추가한 뒤 미리 보기를 드래그하여 각도를 확인하세요. **적용**을 누르면 생성된 레이어 5개를 개별 편집할 수 있습니다.

카테고리에서 **조합 예제**를 선택하면 완성된 효과 24개 중 하나를 불러와 각 파츠를 따로 조정할 수 있습니다.

1. 서버를 실행한 상태에서 [Astral Bloom](http://127.0.0.1:4317/#shader)을 열거나 여섯 가지 프리셋 중 하나를 선택합니다. 드래그로 회전하고 휠로 확대하거나 축소합니다. Space를 누르면 일시 정지됩니다.
2. 레이어를 선택하고 색상 또는 셰이더를 편집합니다. **연동 및 곡선**에서 레이어를 연결하고 시간에 따라 값을 변경할 수 있습니다.
3. 셰이더와 충격파 레이어는 기본적으로 3D 표면을 사용합니다. **표면**에서 **구형 셸 (3D)** 또는 **꽃잎 (3D)**을 선택하고 **깊이**를 조절하세요. 납작한 무늬에는 **평면 (2D)**을 선택하세요.
4. **품질 검사**는 여섯 시점과 같은 순간의 여섯 방향을 보여 줍니다. 각 이미지를 클릭하면 해당 시간과 시점으로 이동합니다. 평면 셰이더나 충격파가 특정 각도에서 사라지면 입체 시안을 만들어 원본과 비교할 수 있습니다.
5. **저장**을 누르면 `.tsubunova.json` 파일이 다운로드됩니다. 브라우저는 마지막 프로젝트를 자동 저장하므로 다른 프로젝트로 전환하기 전에 사본을 저장하세요. **열기**에서 이전 `.flux.json` 파일도 불러올 수 있습니다.
6. **내보내기**를 누르고 대상을 선택합니다. 각 ZIP에는 편집 가능한 프로젝트 JSON이 포함되어 나중에 다른 형식으로 내보낼 수 있습니다.

| 대상 | 결과물 | 사용 방법 |
| --- | --- | --- |
| Unreal Engine 5.8 | C++ 플러그인 및 머티리얼 설치 코드 | [Unreal 안내](../unreal/INSTALL.txt) |
| Unity 6 | 빌트인 렌더 파이프라인용 C# 컴포넌트 및 셰이더 | [Unity 안내](../unity/INSTALL.txt) |
| Godot 4.8 .NET | 재사용 가능한 3D 씬, 공간 셰이더 및 회전 미리 보기(.NET 10 SDK) | [Godot 안내](../godot/INSTALL.txt) |
| 플립북 | 고정 시점의 투명 PNG 시트와 프레임 시간 정보가 담긴 JSON | [제작 가이드](authoring.md) |

## AI와 함께 제작하기

- **[MCP](../mcp/README.md)를 통한 Codex 또는 Claude 사용** — 클라이언트의 모델이 로컬 도구를 호출해 프로젝트를 생성하고 미리보기, 비교, 내보내기를 수행합니다. TsubuNova에 별도 API 키를 설정할 필요가 없습니다. 상단의 **MCP**에서 같은 컴퓨터의 클라이언트와 프로젝트 버전을 공유하세요.
- **외부 채팅** — 생성된 지시문을 채팅에 복사하고 응답으로 받은 JSON을 TsubuNova에 붙여넣습니다.
- **API 직접 사용** — **API 설정**에서 OpenAI, Claude, Gemini 중 하나를 선택한 뒤 모델과 키를 설정합니다. 서버를 종료할 때까지만 사용하거나 Windows 계정별로 암호화해 저장할 수 있습니다. [환경 변수 예시](../.env.example)도 참고하세요.

직접 생성 시 프롬프트와 선택한 입력이 제공업체에 전송됩니다. AI 개선을 사용하면 미리보기 프레임도 전송되며 추가 요금이 발생할 수 있습니다. 편집, 로컬 검사 및 내보내기는 키 없이 오프라인에서도 사용할 수 있습니다.

## 관련 자료

- [제작, 셰이더 및 렌더링](authoring.md) · [Azure Helix 예제](../examples/AzureHelix.tsubunova.json)
- [MCP 설정과 도구 목록](../mcp/README.md) · [개발과 테스트](../CONTRIBUTING.md)
- [MIT 라이선스](../LICENSE) · [번들 의존성 라이선스 고지](../mcp/THIRD-PARTY.txt)
