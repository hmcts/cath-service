-- A list type preference only filters the courts a user subscribes to, so a user with no court subscription has
-- nothing to apply it to. Remove those rows so a later court subscription does not bring old choices back.
DELETE FROM "subscription_list_type" slt
WHERE NOT EXISTS (
  SELECT 1 FROM "subscription" s
  WHERE s."user_id" = slt."user_id" AND s."search_type" = 'LOCATION_ID'
);
