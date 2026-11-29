CREATE TABLE "commande_lignes_confirmees" (
	"id" serial PRIMARY KEY NOT NULL,
	"commande_ligne_id" integer NOT NULL,
	"quantite" double precision NOT NULL,
	"prix_unitaire" double precision,
	"created_at" text NOT NULL,
	CONSTRAINT "commande_lignes_confirmees_commande_ligne_id_unique" UNIQUE("commande_ligne_id"),
	CONSTRAINT "commande_lignes_confirmees_quantite_check" CHECK ("commande_lignes_confirmees"."quantite" > 0)
);
--> statement-breakpoint
ALTER TABLE "commande_lignes_confirmees" ADD CONSTRAINT "commande_lignes_confirmees_commande_ligne_id_commande_lignes_id_fk" FOREIGN KEY ("commande_ligne_id") REFERENCES "public"."commande_lignes"("id") ON DELETE cascade ON UPDATE no action;