from __future__ import annotations

from bot_tv.database.repositories.user_crud import UserCrudMixin
from bot_tv.database.repositories.user_queries import UserQueriesMixin
from bot_tv.database.repositories.user_roles import UserRolesMixin


class UserRepository(UserCrudMixin, UserRolesMixin, UserQueriesMixin):
    """Las personas que conoce una cuenta, y sus roles en el canal."""
