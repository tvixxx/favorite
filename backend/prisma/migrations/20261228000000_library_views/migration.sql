CREATE TYPE "ListsLayout" AS ENUM ('COVERS', 'COLUMNS');
CREATE TYPE "ListAddMode" AS ENUM ('MULTIPLE', 'QUICK', 'INLINE');
CREATE TYPE "ActorsLayout" AS ENUM ('DIRECTORY', 'FILMS');

ALTER TABLE "users"
  ADD COLUMN "lists_layout" "ListsLayout" NOT NULL DEFAULT 'COVERS',
  ADD COLUMN "list_add_mode" "ListAddMode" NOT NULL DEFAULT 'MULTIPLE',
  ADD COLUMN "actors_layout" "ActorsLayout" NOT NULL DEFAULT 'DIRECTORY';

CREATE TABLE "favorite_actors" (
  "user_id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  CONSTRAINT "favorite_actors_pkey" PRIMARY KEY ("user_id", "actor_id"),
  CONSTRAINT "favorite_actors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "favorite_actors_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "actors"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "favorite_actors_actor_id_idx" ON "favorite_actors"("actor_id");
