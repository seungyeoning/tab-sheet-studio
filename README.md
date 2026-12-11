# 마디 · TAB Sheet Studio

영상의 한 줄 악보를 모아 연주용 PDF로 만드는 브라우저 작업실.

**사이트:** https://seungyeoning.github.io/tab-sheet-studio/

첫 화면에서 유튜브 링크를 붙여넣고 Enter를 누른다. 연결 도구가 설정돼 있으면 영상을 바로 가져오며, 없으면 해당 유튜브 탭을 연결한다. 영상이 준비되면 악보 영역과 캡처 버튼이 나타나고, 캡처가 생긴 뒤 PDF 편집이 열린다. 파일·이미지·저장한 작업·샘플은 오른쪽 위 메뉴에 있다.

## 할 수 있는 일

- 유튜브 링크 미리보기 + 선택한 탭 실시간 캡처
- 영상 파일의 악보 변경 자동 감지
- [선택적 연결 도구](companion/README.md)로 유튜브 링크 자동 가져오기
- 드래그 영역 지정 / 자동 영역 제안 / 재생선 무시 / 민감도·검사 간격 조절
- 캡처별 자르기·삭제·되돌리기·순서·마디 메모
- 흰 배경의 A4 PDF, 전체 화면 PNG + 악보 PNG ZIP, 작업 저장/복원
- 명조체 제목·크레딧을 갖춘 클래식 악보 양식, 악보단 높이에 맞춘 자동 페이지 배치, PDF 미리보기

영상과 캡처는 브라우저 안에서 처리한다. GitHub Pages에서 YouTube 프레임을 직접 읽을 수는 없으므로 링크만으로 서버 없이 자동 다운로드한다고 표시하지 않는다. 탭 캡처는 데스크톱 Chrome/Edge에서 권장하며, 모바일은 영상 파일 모드를 사용한다. 사용 권한이 있는 자료로 작업한다.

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

[알고리즘과 한계](docs/ALGORITHM.md) · [연결 도구](companion/README.md)

## 배포

`main`의 GitHub Actions가 단위 테스트 → 빌드 → GitHub Pages 배포를 수행한다. 배포 산출물은 `dist/`에 한정한다. 개인 영상, 이전 악보, 작업 경로, 연결 코드는 공개하지 않는다.

의존 라이브러리: Vite, pdf-lib, fflate. 악보 기호는 원본 화면을 보존하며, 이미지 인식으로 새로운 음표를 만드는 서비스가 아니다.
