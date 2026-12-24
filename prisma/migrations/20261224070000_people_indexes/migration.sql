-- Al borrar una persona, la base comprueba que nadie la nombre: sin esto recorre cada tabla.
CREATE INDEX "idx_chat_history_user" ON "chat_history"("user_id");
CREATE INDEX "idx_channel_users_user" ON "channel_users"("user_id");
CREATE INDEX "idx_account_people_user" ON "account_people"("user_id");
