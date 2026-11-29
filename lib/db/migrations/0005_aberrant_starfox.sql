ALTER TABLE "commandes" ADD COLUMN "facture_proforma_ref" text;--> statement-breakpoint
ALTER TABLE "commandes" ADD COLUMN "facture_commerciale_ref" text;--> statement-breakpoint
ALTER TABLE "commandes" ADD COLUMN "numero_bl" text;--> statement-breakpoint
ALTER TABLE "commandes" ADD COLUMN "numero_conteneur" text;--> statement-breakpoint
ALTER TABLE "paiements_fournisseurs" ADD COLUMN "taux_change" double precision;