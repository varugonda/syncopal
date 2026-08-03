-- Align system shift colors with screenshot legend
-- purple=nights, green=vacation, blue=day/education
update shift_types set color = '#2563eb' where key = 'day' and is_system = true and user_id is null;
update shift_types set color = '#7c3aed' where key = 'night' and is_system = true and user_id is null;
update shift_types set color = '#16a34a' where key = 'vacation' and is_system = true and user_id is null;
update shift_types set color = '#3b82f6' where key = 'education' and is_system = true and user_id is null;
update shift_types set color = '#f43f5e' where key = 'sick' and is_system = true and user_id is null;
