ALTER TABLE "messages"
    ADD COLUMN "reply_to_id" TEXT,
    ADD COLUMN "poll_movie_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "sender_votes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "receiver_votes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "sender_reaction" TEXT,
    ADD COLUMN "receiver_reaction" TEXT,
    ADD COLUMN "interaction_version" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id")
      REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

CREATE INDEX "messages_reply_to_id_idx" ON "messages"("reply_to_id");
