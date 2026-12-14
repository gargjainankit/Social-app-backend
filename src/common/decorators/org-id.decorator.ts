import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export const OrgId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest();
    return (
      request.headers["x-organization-id"] ||
      request.params.organizationId ||
      request.query.organizationId
    );
  }
);
