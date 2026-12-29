import { Module } from '@nestjs/common';
import { TenantController } from './tenant.controller.js';
import { SpacesController } from './spaces.controller.js';
import { DocumentsController } from './documents.controller.js';
import { MiscController } from './misc.controller.js';
import { HealthController, MeController, PlatformController, OAuthController, PublicController } from './root.controller.js';
import { AuthGuard, TenantGuard, SuperAdminGuard } from './http.js';

@Module({
  controllers: [HealthController, MeController, PlatformController, OAuthController, PublicController, TenantController, SpacesController, DocumentsController, MiscController],
  providers: [AuthGuard, TenantGuard, SuperAdminGuard],
})
export class AppModule {}
