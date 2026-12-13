ALTER TABLE "modeles_ruban" DROP CONSTRAINT "modeles_ruban_longueur_check";--> statement-breakpoint
ALTER TABLE "modeles_ruban" ALTER COLUMN "longueur_rouleau_m" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fabrications" ADD COLUMN "reliquat_avant" integer;--> statement-breakpoint
ALTER TABLE "modeles_ruban" ADD COLUMN "reliquat_pieces" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "modeles_ruban" ADD CONSTRAINT "modeles_ruban_reliquat_check" CHECK ("modeles_ruban"."reliquat_pieces" >= 0);--> statement-breakpoint
ALTER TABLE "modeles_ruban" ADD CONSTRAINT "modeles_ruban_longueur_check" CHECK ("modeles_ruban"."longueur_rouleau_m" is null or "modeles_ruban"."longueur_rouleau_m" > 0);