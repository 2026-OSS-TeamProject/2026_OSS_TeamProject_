-- 고정 메뉴 식별자 통일 (feat/fixed-menu-reviews 배포 후 한 번 실행, 다시 실행해도 안전)
-- 한동라운지 세트의 날짜·끼니별 식별자와 Han's Deli 순살찜닭을 고정 메뉴 하나로 합치고,
-- 이미 저장된 식단과 리뷰도 함께 옮긴다. 라운지 메뉴 이름의 띄어쓰기는 무시한다.
BEGIN;
CREATE TEMP TABLE remap ON COMMIT DROP AS
SELECT menu_key AS old_key, cafeteria, kind,
       CASE WHEN cafeteria = 'Han''s Deli' THEN '찜닭' ELSE regexp_replace(menu_key::jsonb->>1, '\s', '', 'g') END AS name
FROM campus.menu
WHERE cafeteria = '한동라운지' OR (cafeteria = 'Han''s Deli' AND replace(name, ' ', '') = '순살찜닭');
ALTER TABLE remap ADD COLUMN new_key text;
UPDATE remap SET new_key = '[' || to_json(cafeteria)::text || ',' || to_json(name)::text || ']';
DELETE FROM remap WHERE old_key = new_key;

INSERT INTO campus.menu (menu_key, cafeteria, name, kind)
SELECT DISTINCT ON (new_key) new_key, cafeteria, name, kind FROM remap ORDER BY new_key
ON CONFLICT (menu_key) DO NOTHING;
UPDATE campus.offering o SET menu_key = r.new_key FROM remap r WHERE o.menu_key = r.old_key;
UPDATE campus.review v SET menu_key = r.new_key FROM remap r WHERE v.menu_key = r.old_key;
DELETE FROM campus.menu m USING remap r WHERE m.menu_key = r.old_key;
COMMIT;
