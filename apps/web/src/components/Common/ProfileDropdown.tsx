"use client";
import React from "react";
import Link from "next/link";
import Image from "next/image";
import { signOut, useSession } from "next-auth/react";
import {
  UncontrolledDropdown,
  DropdownItem,
  DropdownMenu,
  DropdownToggle,
} from "reactstrap";

const avatar1 = "/images/users/avatar-1.jpg";

const ProfileDropdown = () => {
  const { data } = useSession();
  const email = data?.user?.email ?? "";
  const role =
    ((data?.user as { memberships?: { role: string }[] } | undefined)?.memberships?.[0]?.role) ??
    "";

  const handleLogout = () => {
    signOut({ callbackUrl: "/login" });
  };

  return (
    <React.Fragment>
      <UncontrolledDropdown nav inNavbar className="ms-sm-3 header-item topbar-user">
        <DropdownToggle tag="button" type="button" className="btn">
          <span className="d-flex align-items-center">
            <Image
              className="rounded-circle header-profile-user"
              src={avatar1}
              alt="Header Avatar"
              width={40}
              height={40}
            />
            <span className="text-start ms-xl-2">
              <span className="d-none d-xl-inline-block ms-1 fw-medium user-name-text">
                {email || "Kullanıcı"}
              </span>
              <span className="d-none d-xl-block ms-1 fs-12 text-muted user-name-sub-text">
                {role || "—"}
              </span>
            </span>
          </span>
        </DropdownToggle>
        <DropdownMenu className="dropdown-menu-end">
          <h6 className="dropdown-header">Merhaba {email}</h6>
          <DropdownItem className="p-0">
            <Link href="/settings" className="dropdown-item">
              <i className="mdi mdi-cog-outline text-muted fs-16 align-middle me-1"></i>
              <span className="align-middle">Ayarlar</span>
            </Link>
          </DropdownItem>
          <div className="dropdown-divider"></div>
          <DropdownItem tag="div" className="p-0">
            <button type="button" onClick={handleLogout} className="dropdown-item">
              <i className="mdi mdi-logout text-muted fs-16 align-middle me-1" />
              <span className="align-middle">Çıkış</span>
            </button>
          </DropdownItem>
        </DropdownMenu>
      </UncontrolledDropdown>
    </React.Fragment>
  );
};

export default ProfileDropdown;
