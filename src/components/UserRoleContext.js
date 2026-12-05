"use client";

import { createContext, useContext } from "react";

const UserRoleContext = createContext({ role: "manager", userEmail: "" });

export function UserRoleProvider({ role, userEmail, children }) {
  return (
    <UserRoleContext.Provider value={{ role, userEmail: userEmail || "" }}>
      {children}
    </UserRoleContext.Provider>
  );
}

export function useUserRole() {
  return useContext(UserRoleContext);
}
