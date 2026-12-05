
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
