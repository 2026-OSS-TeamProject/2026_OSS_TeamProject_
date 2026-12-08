
## 1. 프로젝트 소개

HGU 한끼는 한동대학교 학생들을 위한 학식 메뉴 조회 및 리뷰 웹서비스이다.

학생들이 날짜별, 식당별 학식 메뉴를 확인하고 다른 학생들이 작성한 별점과 리뷰를 참고하여 식사를 선택할 수 있도록 개발한다. 또한 날씨에 따른 메뉴 추천과 이번 주 인기 메뉴 기능을 통해 기존 학식 조회 서비스와 차별점을 두고자 한다.

## 2. 원본 오픈소스 출처

- 프로젝트명: FoodiesWeb
- GitHub: https://github.com/VanshKing30/FoodiesWeb
- License: MIT

기존 오픈소스의 메뉴 조회, 검색, 별점 입력 기능을 참고하고 학식 서비스에 맞게 수정한다.

## 3. 실행 방법

**사용 기술**

- React
- JavaScript
- Vite
- Tailwind CSS
- REST API
- Vercel

** 실행 방법**

1. GitHub Repository Clone
2. 프로젝트 폴더로 이동
3. `npm install`을 통해 필요한 패키지 설치
4. `npm run dev`를 통해 개발 서버 실행

### 캠퍼스 학교 계정 로그인

Google Cloud에서 웹 애플리케이션 유형의 OAuth 클라이언트를 만들고, 아래 콜백 주소를 승인된 리디렉션 URI로 등록한다. OAuth 앱이 테스트 상태라면 로그인할 Google 계정을 테스트 사용자에 추가한다.
[Google 웹 서버 OAuth 설정](https://developers.google.com/identity/protocols/oauth2/web-server)

```text
<AUTH_ORIGIN>/api/auth?action=callback
```

Vercel 프로젝트 환경 변수에 아래 값을 설정하고 다시 배포한다. 로컬에서는 서버용 `.env.local`에 값을 두고 `vercel dev`로 실행한다. `AUTH_ORIGIN`은 브라우저에서 사용하는 주소와 일치해야 한다.
[Vercel 환경 변수 안내](https://vercel.com/docs/environment-variables)

| 변수 | 값 |
| --- | --- |
| `AUTH_ORIGIN` | 콜백을 받을 서비스 주소. 배포에서는 HTTPS 주소, 로컬에서는 예를 들어 `http://localhost:3000`. 끝에 슬래시를 붙이지 않는다. |
| `GOOGLE_CLIENT_ID` | 웹 OAuth 클라이언트 ID |
| `GOOGLE_CLIENT_SECRET` | 웹 OAuth 클라이언트 보안 비밀번호 |
| `AUTH_SESSION_SECRET` | `openssl rand -hex 32`로 만든 세션 서명 키 |

로그인은 DB 없이 7일 만료의 서명된 HttpOnly 쿠키를 사용한다. 로그아웃은 현재 브라우저의 세션 쿠키를 지운다. 로그인 환경 변수가 없으면 식단 화면에서 로그인 링크를 숨긴다.

Google이 확인한 이메일 주소가 `@handong.ac.kr`이고, Google Workspace 소속 도메인이 `handong.ac.kr` 또는 `handong.edu`인 계정만 로그인할 수 있다. 세션에 계정 식별자와 인증한 학교 도메인을 담고, 이름과 이메일 주소는 저장하지 않는다. 화면에는 학교 계정 인증 상태를 표시한다. 이 검사는 학교 계정 소속을 확인하며 학적 상태는 조회하지 않는다.

| 요청 | 응답 |
| --- | --- |
| `GET /api/auth` | 로그인 활성화 여부와 현재 사용자 |
| `GET /api/auth?action=login` | Google 로그인으로 이동 |
| `GET /api/auth?action=callback` | Google 인증 결과를 처리하고 캠퍼스 홈으로 이동 |
| `POST /api/auth?action=logout` | 같은 서비스 주소에서 보낸 요청의 세션 쿠키 삭제 |

## 4. 주요 변경 및 추가 예정 사항

- 한동대학교 학식 서비스에 맞게 전체 UI 수정
- 날짜별, 식당별 학식 메뉴 조회 기능
- 학식 메뉴별 별점 및 리뷰 작성 기능
- 날씨 API를 활용한 학식 메뉴 추천 기능
- 영양성분 API를 활용한 음식 영양 정보 제공
- 학생들의 별점과 리뷰를 기반으로 한 인기 메뉴 기능
- 학교 이메일을 활용한 사용자 인증 기능 검토


## 5. Vercel 배포 URL

- 배포 URL: https://2026-oss-team-project-mu.vercel.app

리뷰 사진 기능을 배포하기 전에 대상 PostgreSQL에서 `db/campus.sql`을 적용합니다. 기존 리뷰는 그대로 유지됩니다.
- 
