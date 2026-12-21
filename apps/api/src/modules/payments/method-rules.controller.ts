import { Body, Controller, Get, Param, ParseEnumPipe, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  PAYMENT_METHODS,
  type ChooseOrganizationMethodRequest,
  type PaymentMethod,
  type PaymentMethodRule,
  type SetPaymentMethodRuleRequest,
} from '@vtp/shared-types';
import { IsBoolean } from 'class-validator';
import { CurrentAuth, ReqMeta } from '../identity/auth.decorators.js';
import { RequirePlatformPermission } from '../identity/platform-role.guard.js';
import type { Authenticated, RequestMeta } from '../identity/sessions.service.js';
import {
  CurrentOrganization,
  RequireOrganizationAccess,
  type OrganizationAccess,
} from '../organizations/organization-access.js';
import { PaymentMethodRulesService } from './method-rules.service.js';

// The method alone: a DTO over `@Param()` would also receive `organizationId`, and the global
// pipe rejects properties it does not know (that made the organization's switch fail).
const methodPipe = new ParseEnumPipe(Object.fromEntries(PAYMENT_METHODS.map((m) => [m, m])));

class SetRuleDto implements SetPaymentMethodRuleRequest {
  @ApiProperty()
  @IsBoolean()
  enabled!: boolean;
}

class ChooseMethodDto implements ChooseOrganizationMethodRequest {
  @ApiProperty()
  @IsBoolean()
  use!: boolean;
}

/** Platform administrators allow or block each payment method for everybody (ADR-103). */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('payment-methods.manage')
@Controller({ path: 'admin/payment-methods', version: '1' })
export class PlatformMethodRulesController {
  constructor(private readonly rules: PaymentMethodRulesService) {}

  @Get()
  list(): Promise<PaymentMethodRule[]> {
    return this.rules.list(null);
  }

  @Put(':method')
  set(
    @Param('method', methodPipe) method: PaymentMethod,
    @Body() body: SetRuleDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PaymentMethodRule[]> {
    return this.rules.set(null, method, body.enabled, auth, meta);
  }
}

/** …and release or hold back each method for one organization. */
@ApiTags('admin')
@ApiBearerAuth()
@RequirePlatformPermission('payment-methods.manage')
@Controller({ path: 'admin/organizations/:organizationId/payment-methods', version: '1' })
export class OrganizationMethodRulesAdminController {
  constructor(private readonly rules: PaymentMethodRulesService) {}

  @Get()
  list(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ): Promise<PaymentMethodRule[]> {
    return this.rules.list(organizationId);
  }

  @Put(':method')
  set(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Param('method', methodPipe) method: PaymentMethod,
    @Body() body: SetRuleDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PaymentMethodRule[]> {
    return this.rules.set(organizationId, method, body.enabled, auth, meta);
  }
}

/**
 * An organization sees which methods it may use and chooses among the released ones (ADR-110): it
 * can stop offering a method, but cannot undo what the platform held back.
 */
@ApiTags('payments')
@ApiBearerAuth()
@Controller({ path: 'organizations/:organizationId/payment-methods', version: '1' })
export class OrganizationMethodRulesController {
  constructor(private readonly rules: PaymentMethodRulesService) {}

  @Get()
  @RequireOrganizationAccess('finance.view')
  list(@CurrentOrganization() access: OrganizationAccess): Promise<PaymentMethodRule[]> {
    return this.rules.list(access.organization.id);
  }

  @Put(':method')
  @RequireOrganizationAccess('finance.manage')
  choose(
    @CurrentOrganization() access: OrganizationAccess,
    @Param('method', methodPipe) method: PaymentMethod,
    @Body() body: ChooseMethodDto,
    @CurrentAuth() auth: Authenticated,
    @ReqMeta() meta: RequestMeta,
  ): Promise<PaymentMethodRule[]> {
    return this.rules.chooseForOrganization(access.organization.id, method, body.use, auth, meta);
  }
}
