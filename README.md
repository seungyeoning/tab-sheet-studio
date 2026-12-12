# 마디 · TAB Sheet Studio

영상 속 6줄 기타 TAB를 읽어 오선보와 TAB를 함께 그리는 브라우저 작업실.

**사이트:** https://seungyeoning.github.io/tab-sheet-studio/

첫 화면에 **유튜브 링크를 붙여넣거나 영상 파일을 끌어다 놓으세요.** 악보가 바뀔 때마다 줄과 프렛, 음 길이를 읽어 한 곡으로 기보하고 PDF 미리보기를 엽니다.

- 링크를 붙여넣으면 데스크톱 Chrome에서 공유할 탭을 묻습니다. **현재 탭**을 선택하면 영상이 자동 재생됩니다. [연결 도구](companion/README.md)를 켜서 연 탭에서는 공유 없이 진행합니다.
- 파일은 오른쪽 위 메뉴에서도 선택할 수 있습니다. 영상을 서버에 올리지 않습니다.
- 결과 화면에서 **PDF**를 인쇄하거나 **MusicXML**을 받아 악보 편집기에서 음표를 수정할 수 있습니다. 파일 분석은 중지한 뒤 영역과 감도를 바꿔 다시 실행할 수 있습니다.

## 할 수 있는 일

- 유튜브 자동 재생 및 플레이어 영역 실시간 캡처
- 영상 파일의 악보 변경 자동 감지
- [선택적 연결 도구](companion/README.md)로 유튜브 링크 자동 가져오기
- 자동 영역 찾기와 수동 조절, 재생선 무시, 민감도와 검사 간격 조절
- 캡처별 자르기·삭제·되돌리기·순서·마디 메모
- 흰 배경의 A4 PDF, 전체 화면 PNG + 악보 PNG ZIP, 작업 저장/복원
- 오선보 + TAB PDF와 MusicXML 4.0 출력, 마디 단위 줄바꿈, 판독이 불확실한 마디 번호 확인

표준 튜닝(EADGBE)과 4/4박자를 가정합니다. 화면에 한 단씩 인쇄된 기타 TAB가 필요합니다. 글꼴, 기울기, 해상도에 따라 프렛·박자·코드가 틀릴 수 있습니다. 다른 튜닝, 변박, 밴딩 등 주법은 원본과 대조하세요. 반복 구간은 영상에 나온 순서대로 펼칩니다.

유튜브에서 외부 재생을 허용하지 않거나 탭 공유를 지원하지 않는 브라우저에서는 영상 파일을 사용하세요. 사용 권한이 있는 영상으로 작업하세요.

## 개발

Node.js 22.12 이상.

```sh
npm ci
npm run dev
npm test
npm run build
```

브라우저 테스트는 Chrome이 설치된 환경에서 개발 서버 실행 후 `node tests/browser-smoke.cjs`로 실행한다. 연결 도구의 접근 제어 테스트는 `python3 tests/companion_test.py`.

출력 양식·미리보기·작업 복원·모바일 검사는 `node tests/browser-layout.cjs`로 실행한다. 별도 보관한 악보단 이미지로 검증하려면 `MADI_PANEL_DIR`에 해당 폴더를 지정한다. 참조 PDF와 곡의 캡처는 저장소에 포함하지 않는다.

진입 화면, 링크 유효성, 연결 실패와 취소, 390px 화면은 `node tests/browser-entry.cjs`로 검사한다. `MADI_URL`을 지정하면 배포 주소에서도 같은 진입 흐름을 검사한다. 연결 오류·취소 응답은 테스트에서 모의한다.

자동 실행, 중지, 공유 종료, 파일 끌어놓기, PDF 완료 화면은 `node tests/browser-auto.cjs`로 확인한다. 이 테스트는 합성 영상과 모의 플레이어를 사용한다. 별도로 보관한 검증 영상은 미리보기 서버를 4173 포트에서 실행하고 `MADI_SOURCE=/path/to/video.mp4 node tests/browser-video.cjs`로 검사한다.

[알고리즘과 한계](docs/ALGORITHM.md) · [연결 도구](companion/README.md)

## 배포

`main`의 GitHub Actions가 단위 테스트 → 빌드 → GitHub Pages 배포를 수행한다. 배포 산출물은 `dist/`에 한정한다. 개인 영상, 이전 악보, 작업 경로, 연결 코드는 공개하지 않는다.

Vite, pdf-lib, @pdf-lib/fontkit, fflate를 사용합니다. [Bravura](https://github.com/steinbergmedia/bravura)와 [나눔명조](https://github.com/google/fonts/tree/main/ofl/nanummyeongjo)는 SIL Open Font License 1.1로 배포되며 라이선스 전문은 public/fonts에 있습니다.
